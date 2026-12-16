import {
  formatCompetitionNamePtBr,
  formatSeasonLabelPtBr,
} from './footballFormatters';
import {
  resolveOfficialEmbedSource,
  sanitizeExternalHttpsUrl,
} from './mediaPlayer';
import type { Agenda2027Payload, AgendaMatch2027 } from '../types/agenda';
import type { BroadcastPlatformConfig } from '../types/domain';
import type { FootballOverviewPayload, RealMatchFixture } from '../types/football';

export type BroadcastReferenceKind = 'live' | 'upcoming' | 'recent' | 'none';

export type BroadcastAvailabilityStatus =
  | 'confirmed_free'
  | 'confirmed_paid'
  | 'unconfirmed'
  | 'unavailable';

export interface BroadcastStatusDescriptor {
  status: BroadcastAvailabilityStatus;
  label: string;
  shortLabel: string;
  description: string;
}

export const BROADCAST_STATUS_LEGEND: readonly BroadcastStatusDescriptor[] = [
  {
    status: 'confirmed_free',
    label: 'Transmissão gratuita',
    shortLabel: 'Gratuita oficial',
    description:
      'Sinal oficial aberto e autorizado para reprodução incorporada ou abertura direta sem assinatura.',
  },
  {
    status: 'confirmed_paid',
    label: 'Transmissão confirmada',
    shortLabel: 'Confirmada (externa)',
    description:
      'Emissora ou streaming oficial confirmado pela competição, com abertura na plataforma detentora dos direitos.',
  },
  {
    status: 'unconfirmed',
    label: 'Informação ainda não confirmada',
    shortLabel: 'Ainda não confirmada',
    description:
      'Partida registrada, mas a grade oficial gratuita não informou a emissora confirmada para este confronto.',
  },
  {
    status: 'unavailable',
    label: 'Transmissão indisponível',
    shortLabel: 'Indisponível',
    description:
      'Não há transmissão ao vivo ou agendada aberta disponível para incorporação neste momento.',
  },
];

export interface OfficialBroadcastStream {
  id: string;
  title: string;
  providerName: string;
  providerType: 'youtube' | 'official-embed' | 'external-only';
  matchLabel: string;
  competitionLabel: string;
  scheduledAtIso: string | null;
  isFreeOfficial: boolean;
  embedAllowed: boolean;
  externalUrl: string;
  embedUrl?: string | null;
  youtubeVideoId?: string | null;
  thumbnailUrl?: string | null;
  availabilityStatus: Extract<
    BroadcastAvailabilityStatus,
    'confirmed_free' | 'confirmed_paid'
  >;
  notes?: string;
}

export type BroadcastPlaybackPlan =
  | {
      mode: 'embedded';
      canEmbed: true;
      provider: 'youtube' | 'official-embed';
      videoId?: string;
      embedUrl: string;
      externalUrl: string;
      statusBadge: string;
      notice: string;
    }
  | {
      mode: 'external_only';
      canEmbed: false;
      reason: 'requires_subscription' | 'embed_not_allowed' | 'untrusted_or_invalid_embed';
      externalUrl: string | null;
      statusBadge: string;
      notice: string;
    };

export interface OfficialBroadcastCatalog {
  overallStatus: BroadcastAvailabilityStatus;
  statusLabel: string;
  headline: string;
  explanation: string;
  streams: OfficialBroadcastStream[];
  embeddableCount: number;
  externalOnlyCount: number;
}

export interface BroadcastMatchContext {
  kind: BroadcastReferenceKind;
  match: RealMatchFixture | null;
  competitionLabel: string | null;
  season: number | null;
  competitionKeyword: string | null;
  headline: string;
  transparencyNote: string;
}

function resolveCompetitionKeyword(leagueName: string): string | null {
  const normalized = leagueName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (normalized.includes('brasileir') || normalized.includes('serie a')) {
    return 'brasileirao';
  }
  if (normalized.includes('copa do brasil')) {
    return 'copa do brasil';
  }
  if (normalized.includes('libertadores')) {
    return 'libertadores';
  }
  if (normalized.includes('paulist')) {
    return 'paulista';
  }
  return null;
}

/**
 * Pure helper that determines whether an official broadcast entry may be played
 * inside CENTRAL TRICOLOR or must open exclusively on the rights holder platform.
 * Never bypasses paywalls, geo-restrictions, or non-embeddable policies.
 */
export function resolveBroadcastPlaybackPlan(
  stream: OfficialBroadcastStream,
  origin?: string | null
): BroadcastPlaybackPlan {
  const safeExternalUrl = sanitizeExternalHttpsUrl(stream.externalUrl);

  if (!stream.isFreeOfficial || stream.availabilityStatus === 'confirmed_paid') {
    return {
      mode: 'external_only',
      canEmbed: false,
      reason: 'requires_subscription',
      externalUrl: safeExternalUrl,
      statusBadge: 'Transmissão confirmada · plataforma externa',
      notice:
        'Transmissão oficial pertencente a plataforma com direitos exclusivos ou assinatura. O player incorporado é desabilitado para respeitar os direitos de exibição.',
    };
  }

  if (!stream.embedAllowed || stream.providerType === 'external-only') {
    return {
      mode: 'external_only',
      canEmbed: false,
      reason: 'embed_not_allowed',
      externalUrl: safeExternalUrl,
      statusBadge: 'Transmissão gratuita · abrir na plataforma original',
      notice:
        'A transmissão gratuita oficial não autoriza reprodução incorporada fora do serviço original. Use o botão para assistir diretamente na plataforma.',
    };
  }

  const resolved = resolveOfficialEmbedSource({
    url: stream.externalUrl,
    embedUrl: stream.embedUrl,
    videoId: stream.youtubeVideoId,
    origin,
  });

  if (!resolved.ok) {
    return {
      mode: 'external_only',
      canEmbed: false,
      reason: 'untrusted_or_invalid_embed',
      externalUrl: resolved.externalUrl,
      statusBadge: 'Transmissão gratuita · abrir na plataforma original',
      notice: resolved.message,
    };
  }

  return {
    mode: 'embedded',
    canEmbed: true,
    provider: resolved.provider,
    videoId: resolved.provider === 'youtube' ? resolved.videoId : undefined,
    embedUrl: resolved.embedUrl,
    externalUrl: resolved.externalUrl,
    statusBadge: 'Transmissão gratuita oficial · player integrado',
    notice:
      'Sinal oficial gratuito autorizado para reprodução incorporada (sem reprodução automática).',
  };
}

/**
 * Resolves the active official sports broadcast catalog honestly.
 * Editorial YouTube videos from the Vídeos module are NEVER mixed here.
 * When no verified free/confirmed broadcast feed exists for the current season state,
 * returns an empty stream list with an explicit unavailable/unconfirmed classification.
 */
export function resolveOfficialBroadcastCatalog(
  overview: FootballOverviewPayload | null,
  verifiedStreams: readonly OfficialBroadcastStream[] = []
): OfficialBroadcastCatalog {
  const validStreams = verifiedStreams.filter(
    (stream) => Boolean(sanitizeExternalHttpsUrl(stream.externalUrl))
  );

  if (validStreams.length > 0) {
    const embeddableCount = validStreams.filter(
      (stream) => resolveBroadcastPlaybackPlan(stream).canEmbed
    ).length;
    const externalOnlyCount = validStreams.length - embeddableCount;
    const hasFree = validStreams.some((s) => s.isFreeOfficial);

    return {
      overallStatus: hasFree ? 'confirmed_free' : 'confirmed_paid',
      statusLabel: hasFree ? 'Transmissão gratuita' : 'Transmissão confirmada',
      headline: hasFree
        ? 'Transmissão oficial gratuita disponível'
        : 'Transmissão oficial confirmada em plataforma externa',
      explanation: hasFree
        ? 'Transmissões gratuitas oficiais com incorporação autorizada podem ser reproduzidas abaixo ou abertas na plataforma original.'
        : 'As transmissões confirmadas abaixo exigem abertura na plataforma detentora dos direitos.',
      streams: validStreams,
      embeddableCount,
      externalOnlyCount,
    };
  }

  const isSeasonEnded =
    Boolean(overview?.isSeasonEnded) ||
    (overview?.status === 'ready' &&
      !overview.live.isLive &&
      overview.upcomingFixtures.length === 0 &&
      overview.recentResults.length > 0);

  if (overview?.status === 'ready' && overview.live.isLive && overview.live.fixture) {
    return {
      overallStatus: 'unconfirmed',
      statusLabel: 'Informação ainda não confirmada',
      headline: 'Partida ao vivo sem sinal gratuito confirmado na fonte atual',
      explanation:
        'A partida do São Paulo está em andamento, mas nenhuma transmissão gratuita incorporável oficial foi confirmada pela fonte conectada. Consulte os detentores oficiais abaixo.',
      streams: [],
      embeddableCount: 0,
      externalOnlyCount: 0,
    };
  }

  if (overview?.status === 'ready' && overview.upcomingFixtures.length > 0) {
    return {
      overallStatus: 'unconfirmed',
      statusLabel: 'Informação ainda não confirmada',
      headline: 'Grade oficial de transmissão ainda não confirmada',
      explanation:
        'A fonte gratuita utilizada registra o próximo confronto do São Paulo, mas não fornece link de transmissão oficial gratuita ou grade confirmada de emissoras.',
      streams: [],
      embeddableCount: 0,
      externalOnlyCount: 0,
    };
  }

  if (isSeasonEnded) {
    return {
      overallStatus: 'unavailable',
      statusLabel: 'Transmissão indisponível',
      headline: 'Nenhuma transmissão esportiva oficial em andamento',
      explanation:
        'A temporada 2026 do Brasileirão Série A está encerrada e não há transmissão ao vivo ou agendada autorizada para reprodução neste momento. Vídeos editoriais dos canais do YouTube permanecem separados no módulo Vídeos.',
      streams: [],
      embeddableCount: 0,
      externalOnlyCount: 0,
    };
  }

  return {
    overallStatus: 'unavailable',
    statusLabel: 'Transmissão indisponível',
    headline: 'Nenhuma transmissão oficial gratuita disponível no momento',
    explanation:
      'Quando houver uma transmissão oficial gratuita autorizada (como sinal oficial aberto no YouTube ou provedor oficial incorporável), o player 16:9 será ativado automaticamente aqui sem exigir assinatura.',
    streams: [],
    embeddableCount: 0,
    externalOnlyCount: 0,
  };
}

/**
 * Pure helper that derives the real 2026 match reference for the Onde Assistir
 * module without fabricating confirmed broadcaster assignments.
 */
export function buildBroadcastMatchContext(
  overview: FootballOverviewPayload | null
): BroadcastMatchContext {
  if (!overview || overview.status !== 'ready') {
    return {
      kind: 'none',
      match: null,
      competitionLabel: null,
      season: overview?.activeSeason ?? null,
      competitionKeyword: null,
      headline: 'Calendário 2026 ainda não carregado',
      transparencyNote:
        'A API Dados Futebol (plano gratuito) fornece tabela, rodadas e placar ao vivo, mas não disponibiliza grade oficial de emissoras por partida. Nenhuma transmissão é simulada.',
    };
  }

  const liveMatch = overview.live.isLive ? overview.live.fixture : null;
  const upcomingMatch = overview.upcomingFixtures[0] ?? null;
  const recentMatch = overview.recentResults[0] ?? null;
  const isSeasonEnded =
    Boolean(overview.isSeasonEnded) ||
    (!liveMatch && !upcomingMatch && Boolean(recentMatch));

  if (liveMatch) {
    const competitionLabel = `${formatCompetitionNamePtBr(liveMatch.leagueName)} ${liveMatch.season}`;
    return {
      kind: 'live',
      match: liveMatch,
      competitionLabel,
      season: liveMatch.season,
      competitionKeyword: resolveCompetitionKeyword(liveMatch.leagueName),
      headline: 'Partida do São Paulo em andamento agora',
      transparencyNote:
        'A API Dados Futebol gratuita detecta a partida ao vivo, mas não informa a emissora oficial de TV/streaming. Confirme o canal na grade oficial da competição.',
    };
  }

  if (upcomingMatch) {
    const competitionLabel = `${formatCompetitionNamePtBr(upcomingMatch.leagueName)} ${upcomingMatch.season}`;
    return {
      kind: 'upcoming',
      match: upcomingMatch,
      competitionLabel,
      season: upcomingMatch.season,
      competitionKeyword: resolveCompetitionKeyword(upcomingMatch.leagueName),
      headline: `Próximo jogo registrado · ${competitionLabel}`,
      transparencyNote:
        'Confronto, data e estádio vêm da API Dados Futebol 2026. Como o plano gratuito não inclui grade de direitos de transmissão por partida, os detentores habituais da competição são listados abaixo apenas como referência.',
    };
  }

  if (recentMatch) {
    const seasonLabel = formatSeasonLabelPtBr(recentMatch.season, isSeasonEnded);
    const competitionLabel = `${formatCompetitionNamePtBr(recentMatch.leagueName)} ${seasonLabel}`;
    return {
      kind: 'recent',
      match: recentMatch,
      competitionLabel,
      season: recentMatch.season,
      competitionKeyword: resolveCompetitionKeyword(recentMatch.leagueName),
      headline: `Sem próximo jogo agendado na fonte gratuita · Último confronto (${competitionLabel})`,
      transparencyNote:
        'Todas as 38 rodadas do Brasileirão Série A 2026 (encerrada) já foram concluídas na API Dados Futebol gratuita e a Copa do Brasil 2026 exige plano Pro. Quando novos jogos agendados entrarem na fonte gratuita, eles aparecerão automaticamente aqui.',
    };
  }

  return {
    kind: 'none',
    match: null,
    competitionLabel: null,
    season: overview.activeSeason,
    competitionKeyword: null,
    headline: 'Nenhuma partida futura disponível na fonte gratuita',
    transparencyNote:
      'A API Dados Futebol gratuita não inclui grade de emissoras por jogo. O diretório abaixo mantém os detentores oficiais mapeados para consulta rápida.',
  };
}

export function isTypicalRightsHolderForCompetition(
  platform: BroadcastPlatformConfig,
  competitionKeyword: string | null
): boolean {
  if (!competitionKeyword) {
    return false;
  }
  const normalizedTypical = platform.typicalCompetitions
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return normalizedTypical.includes(competitionKeyword);
}

export interface ConfirmedAgendaBroadcastItem {
  matchId: string;
  competitionShortName: string;
  squadCategory: AgendaMatch2027['squadCategory'];
  stageLabel: string;
  homeTeamName: string;
  awayTeamName: string;
  isSpfcHome: boolean;
  dateIso: string | null;
  timeBrasilia: string | null;
  venueLabel: string | null;
  broadcastLabel: string;
  distributionLabel: string;
  distributionType: AgendaMatch2027['broadcast']['distributionType'];
  broadcastStatus: AgendaMatch2027['broadcast']['status'];
  sourceOrganization: AgendaMatch2027['officialSource']['organization'];
  sourceUrl: string;
  documentUrl: string | null;
}

/**
 * Extracts officially confirmed 2027 match broadcasts (e.g. Copinha 2027 from FPF)
 * while strictly keeping distribution types distinct (free YouTube vs open TV)
 * and never fabricating player embeds.
 */
export function extractConfirmedAgenda2027Broadcasts(
  agenda2027: Agenda2027Payload | null
): ConfirmedAgendaBroadcastItem[] {
  if (!agenda2027 || agenda2027.status !== 'ready') {
    return [];
  }
  return agenda2027.matches
    .filter((m) => m.fieldStatus.broadcast === 'confirmed' && m.broadcast.isConfirmed)
    .map((m) => ({
      matchId: m.id,
      competitionShortName: m.competitionShortName,
      squadCategory: m.squadCategory,
      stageLabel: m.stageLabel,
      homeTeamName: m.homeTeamName,
      awayTeamName: m.awayTeamName,
      isSpfcHome: m.isSpfcHome,
      dateIso: m.dateIso,
      timeBrasilia: m.timeBrasilia,
      venueLabel: m.venueName
        ? m.venueCity
          ? `${m.venueName} · ${m.venueCity}`
          : m.venueName
        : null,
      broadcastLabel: m.broadcast.label,
      distributionLabel: m.broadcast.distributionLabel,
      distributionType: m.broadcast.distributionType,
      broadcastStatus: m.broadcast.status,
      sourceOrganization: m.officialSource.organization,
      sourceUrl: m.officialSource.url,
      documentUrl: m.officialSource.documentUrl,
    }));
}

