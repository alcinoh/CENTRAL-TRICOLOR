import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AGENDA_2027_VERIFIED_AT_ISO,
  cloneOfficialAgendaMatches2027,
  cloneOfficialCompetitions2027,
} from '../config/agenda2027OfficialSeed';
import type {
  Agenda2027Payload,
  AgendaCompetitionId,
  AgendaConfirmationLevel,
  AgendaDivergenceRecord,
  AgendaFieldStatus,
  AgendaInformativeReference,
  AgendaMatch2027,
  AgendaOfficialNotice,
  AgendaSourceOrganization,
} from '../types/agenda';
import type { NewsFeedPayload, RealNewsArticle } from '../types/media';
import {
  dadosFutebolProvider,
  type DadosFutebolRawCompetition,
  type DadosFutebolRawRound,
} from './dadosFutebolProvider';
import { newsProvider } from './newsProvider';

const AGENDA_2027_CACHE_FILE = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-agenda-2027-cache-v1.json'
);

export const AGENDA_2027_TTL_MS = {
  standard: 6 * 60 * 60 * 1000, // 6 hours
  nearMatchWindow: 30 * 60 * 1000, // 30 minutes when confirmed match is within 72h
  secondaryProbe: 24 * 60 * 60 * 1000, // 24 hours for secondary API 2027 coverage probe
  manualCooldown: 90 * 1000, // 90 seconds guard on manual refresh
} as const;

const NEAR_MATCH_WINDOW_MS = 72 * 60 * 60 * 1000;

export interface SecondaryAgendaFixtureCandidate {
  externalMatchId: number;
  competitionId: number;
  competitionSlug: string;
  competitionName: string;
  season: number;
  homeTeamName: string;
  awayTeamName: string;
  kickoffIso: string | null;
  dateIso: string | null;
  timeBrasilia: string | null;
  venueName: string | null;
  statusLabel: string;
}

export interface SecondaryAgendaFetchResult {
  checked: boolean;
  has2027Coverage: boolean;
  sourceLabel: string;
  fixtures: SecondaryAgendaFixtureCandidate[];
}

const CANONICAL_CLUB_DICTIONARY: Readonly<Record<string, string>> = {
  'sao paulo': 'sao-paulo',
  'sao paulo fc': 'sao-paulo',
  'sao paulo futebol clube': 'sao-paulo',
  'sao paulo sub 20': 'sao-paulo',
  'sao paulo sub20': 'sao-paulo',
  spfc: 'sao-paulo',

  quixada: 'quixada',
  'quixada fc': 'quixada',
  'quixada futebol clube': 'quixada',

  'capitao poco': 'capitao-poco',
  'capitao poco ec': 'capitao-poco',
  'capitao poco esporte clube': 'capitao-poco',

  'gremio sao carlense': 'gremio-sao-carlense',
  'gremio desportivo sao carlense': 'gremio-sao-carlense',
  'gd sao carlense': 'gremio-sao-carlense',

  mirassol: 'mirassol',
  'mirassol fc': 'mirassol',
  'mirassol futebol clube': 'mirassol',

  portuguesa: 'portuguesa',
  'portuguesa sp': 'portuguesa',
  'portuguesa de desportos': 'portuguesa',
  'associacao portuguesa de desportos': 'portuguesa',
  'portuguesa saf': 'portuguesa',

  corinthians: 'corinthians',
  'sc corinthians': 'corinthians',
  'sc corinthians paulista': 'corinthians',
  'sport club corinthians paulista': 'corinthians',

  santos: 'santos',
  'santos fc': 'santos',
  'santos futebol clube': 'santos',

  'sao bernardo': 'sao-bernardo',
  'sao bernardo fc': 'sao-bernardo',
  'sao bernardo futebol clube': 'sao-bernardo',

  'botafogo sp': 'botafogo-sp',
  'botafogo futebol clube': 'botafogo-sp',
  'botafogo de ribeirao preto': 'botafogo-sp',

  palmeiras: 'palmeiras',
  'se palmeiras': 'palmeiras',
  'sociedade esportiva palmeiras': 'palmeiras',

  novorizontino: 'novorizontino',
  'gremio novorizontino': 'novorizontino',
};

export function normalizeAgendaText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalizeClubKey(clubName: string): string {
  const normalized = normalizeAgendaText(clubName);
  if (!normalized) {
    return '';
  }
  const mapped = CANONICAL_CLUB_DICTIONARY[normalized];
  if (mapped) {
    return mapped;
  }
  return normalized.replace(/\s+/g, '-');
}

export function mapSecondaryCompetitionId(
  slug: string | null | undefined,
  name: string | null | undefined,
  season: number
): AgendaCompetitionId | null {
  if (season !== 2027) {
    return null;
  }
  const normSlug = normalizeAgendaText(slug ?? '');
  const normName = normalizeAgendaText(name ?? '');
  const combined = `${normSlug} ${normName}`;

  if (
    combined.includes('copinha') ||
    combined.includes('copa sao paulo de futebol junior') ||
    combined.includes('copa sao paulo jr')
  ) {
    return 'copinha-2027';
  }
  if (
    combined.includes('paulistao') ||
    combined.includes('campeonato paulista') ||
    normSlug === 'paulista' ||
    normSlug === 'paulista serie a1'
  ) {
    return 'paulistao-2027';
  }
  if (
    normSlug === 'brasileirao serie a' ||
    combined.includes('campeonato brasileiro serie a') ||
    combined.includes('brasileirao serie a')
  ) {
    return 'brasileirao-2027';
  }
  return null;
}

/**
 * Mandatory confirmation rule:
 * - 'confirmed': date AND time officially confirmed (independent of venue/broadcast).
 * - 'partial': official matchup or field confirmed, but date or time still unannounced.
 * - 'unannounced': insufficient official information.
 */
export function deriveConfirmationLevel(
  fieldStatus: AgendaFieldStatus,
  hasOfficialMatchup: boolean
): AgendaConfirmationLevel {
  if (fieldStatus.date === 'confirmed' && fieldStatus.time === 'confirmed') {
    return 'confirmed';
  }
  if (
    hasOfficialMatchup ||
    fieldStatus.date === 'confirmed' ||
    fieldStatus.time === 'confirmed' ||
    fieldStatus.venue === 'confirmed' ||
    fieldStatus.broadcast === 'confirmed'
  ) {
    return 'partial';
  }
  return 'unannounced';
}

function normalizeVenueKey(venue: string | null | undefined): string {
  const norm = normalizeAgendaText(venue ?? '');
  if (!norm) {
    return '';
  }
  if (norm.includes('morumbi')) {
    return 'morumbis';
  }
  if (norm.includes('luiz augusto de oliveira') || norm.includes('luisao')) {
    return 'prof-luiz-augusto-de-oliveira';
  }
  return norm;
}

export function reconcileAgendaWithSecondaryFixtures(
  officialMatches: AgendaMatch2027[],
  secondaryFixtures: SecondaryAgendaFixtureCandidate[],
  observedAtIso: string
): {
  matches: AgendaMatch2027[];
  divergences: AgendaDivergenceRecord[];
  enrichedCount: number;
} {
  const matches = officialMatches.map((match) => ({
    ...match,
    broadcast: { ...match.broadcast, channels: [...match.broadcast.channels] },
    fieldStatus: { ...match.fieldStatus },
    officialSource: { ...match.officialSource },
    secondaryApiReference: match.secondaryApiReference ? { ...match.secondaryApiReference } : null,
  }));
  const divergences: AgendaDivergenceRecord[] = [];
  let enrichedCount = 0;

  for (const candidate of secondaryFixtures) {
    const competitionId = mapSecondaryCompetitionId(
      candidate.competitionSlug,
      candidate.competitionName,
      candidate.season
    );
    if (!competitionId) {
      continue;
    }

    const candHome = canonicalizeClubKey(candidate.homeTeamName);
    const candAway = canonicalizeClubKey(candidate.awayTeamName);
    if (!candHome || !candAway) {
      continue;
    }

    // 1. Exact 4-key match: competitionId + season(2027) + canonicalHome + canonicalAway
    const exactMatch = matches.find(
      (m) =>
        m.competitionId === competitionId &&
        m.season === 2027 &&
        canonicalizeClubKey(m.homeTeamName) === candHome &&
        canonicalizeClubKey(m.awayTeamName) === candAway
    );

    if (!exactMatch) {
      // Check if home/away was inverted compared to official seed — NEVER merge, log divergence
      const invertedMatch = matches.find(
        (m) =>
          m.competitionId === competitionId &&
          m.season === 2027 &&
          canonicalizeClubKey(m.homeTeamName) === candAway &&
          canonicalizeClubKey(m.awayTeamName) === candHome
      );
      if (invertedMatch) {
        divergences.push({
          matchId: invertedMatch.id,
          competitionId,
          field: 'home_away',
          officialValue: `${invertedMatch.homeTeamName} × ${invertedMatch.awayTeamName}`,
          secondaryValue: `${candidate.homeTeamName} × ${candidate.awayTeamName}`,
          secondarySource: 'dados-futebol',
          resolution: 'kept_official',
          note: 'Mando de campo divergente na API secundária; mantido o mando da tabela oficial sem mesclagem.',
          detectedAtIso: observedAtIso,
        });
      }
      continue;
    }

    // 2. Compare officially confirmed fields: NEVER overwrite official data, always log divergences
    if (
      exactMatch.fieldStatus.date === 'confirmed' &&
      candidate.dateIso &&
      exactMatch.dateIso &&
      candidate.dateIso !== exactMatch.dateIso
    ) {
      divergences.push({
        matchId: exactMatch.id,
        competitionId,
        field: 'date',
        officialValue: exactMatch.dateIso,
        secondaryValue: candidate.dateIso,
        secondarySource: 'dados-futebol',
        resolution: 'kept_official',
        note: 'Data divergente na API secundária; preservada a data oficial confirmada.',
        detectedAtIso: observedAtIso,
      });
    }

    if (
      exactMatch.fieldStatus.time === 'confirmed' &&
      candidate.timeBrasilia &&
      exactMatch.timeBrasilia &&
      candidate.timeBrasilia !== exactMatch.timeBrasilia
    ) {
      divergences.push({
        matchId: exactMatch.id,
        competitionId,
        field: 'time',
        officialValue: exactMatch.timeBrasilia,
        secondaryValue: candidate.timeBrasilia,
        secondarySource: 'dados-futebol',
        resolution: 'kept_official',
        note: 'Horário divergente na API secundária; preservado o horário oficial confirmado.',
        detectedAtIso: observedAtIso,
      });
    }

    if (
      exactMatch.fieldStatus.venue === 'confirmed' &&
      candidate.venueName &&
      exactMatch.venueName &&
      normalizeVenueKey(candidate.venueName) !== normalizeVenueKey(exactMatch.venueName)
    ) {
      divergences.push({
        matchId: exactMatch.id,
        competitionId,
        field: 'venue',
        officialValue: exactMatch.venueName,
        secondaryValue: candidate.venueName,
        secondarySource: 'dados-futebol',
        resolution: 'kept_official',
        note: 'Estádio divergente na API secundária; preservado o local oficial confirmado.',
        detectedAtIso: observedAtIso,
      });
    }

    // 3. Attach secondary API reference WITHOUT ever promoting confirmationLevel or official fieldStatus
    const hasUsefulReference = Boolean(
      candidate.dateIso || candidate.timeBrasilia || candidate.venueName
    );
    if (hasUsefulReference && exactMatch.confirmationLevel !== 'confirmed') {
      exactMatch.secondaryApiReference = {
        provider: 'dados-futebol',
        externalMatchId: candidate.externalMatchId,
        competitionId: candidate.competitionId,
        competitionName: candidate.competitionName,
        kickoffIso: candidate.kickoffIso,
        dateIso: candidate.dateIso,
        timeBrasilia: candidate.timeBrasilia,
        venueName: candidate.venueName,
        statusLabel: candidate.statusLabel,
        observedAtIso,
        note: 'Referência secundária (API Dados Futebol) aguardando confirmação oficial da FPF/CBF; não promove a partida para confirmada.',
      };
      enrichedCount += 1;
    }

    // Re-enforce strict confirmation semantics from official fieldStatus only
    exactMatch.confirmationLevel = deriveConfirmationLevel(exactMatch.fieldStatus, true);
  }

  return { matches, divergences, enrichedCount };
}

function detectOfficialOrganization(article: RealNewsArticle): AgendaSourceOrganization | null {
  if (article.sourceId === 'spfc-oficial') {
    return 'SPFC';
  }
  if (article.sourceId === 'fpf-oficial') {
    return 'FPF';
  }
  if (article.sourceId === 'cbf-oficial') {
    return 'CBF';
  }
  try {
    const hostname = new URL(article.url).hostname.toLowerCase();
    if (hostname === 'saopaulofc.net' || hostname.endsWith('.saopaulofc.net')) {
      return 'SPFC';
    }
    if (hostname === 'futebolpaulista.com.br' || hostname.endsWith('.futebolpaulista.com.br')) {
      return 'FPF';
    }
    if (hostname === 'cbf.com.br' || hostname.endsWith('.cbf.com.br')) {
      return 'CBF';
    }
  } catch {
    return null;
  }
  return null;
}

const AGENDA_NOTICE_KEYWORDS = [
  'tabela',
  'calendario',
  'desmembramento',
  'horario',
  'horarios',
  'datas',
  'estreia',
  'grupo 15',
  'transmissao',
  'sede',
  'rodada',
  'confronto',
  'confrontos',
] as const;

function matchCompetitionsFromText(text: string): AgendaCompetitionId[] {
  const matched: AgendaCompetitionId[] = [];
  if (
    text.includes('copinha') ||
    text.includes('copa sao paulo') ||
    text.includes('sub 20') ||
    text.includes('sub20') ||
    text.includes('sao carlos')
  ) {
    matched.push('copinha-2027');
  }
  if (text.includes('paulistao') || text.includes('campeonato paulista') || text.includes('fpf')) {
    matched.push('paulistao-2027');
  }
  if (
    text.includes('brasileirao') ||
    text.includes('campeonato brasileiro') ||
    text.includes('serie a') ||
    text.includes('cbf')
  ) {
    matched.push('brasileirao-2027');
  }
  return matched;
}

/**
 * Mandatory separation rule:
 * - officialUpdateNotices[] accepts EXCLUSIVELY FPF, SPFC, and CBF communications.
 * - Secondary journalistic sources (e.g. ge.globo, UOL) are routed strictly to informativeReferences[].
 * - Neither array mutates or promotes official match data.
 */
export function partitionAgendaNotices(articles: RealNewsArticle[]): {
  officialUpdateNotices: AgendaOfficialNotice[];
  informativeReferences: AgendaInformativeReference[];
} {
  const officialUpdateNotices: AgendaOfficialNotice[] = [];
  const informativeReferences: AgendaInformativeReference[] = [];

  for (const article of articles) {
    const combined = normalizeAgendaText(`${article.title} ${article.summary}`);
    const mentions2027 = combined.includes('2027');
    const matchedCompetitions = matchCompetitionsFromText(combined);
    const hasScheduleKeyword = AGENDA_NOTICE_KEYWORDS.some((kw) => combined.includes(kw));

    if (!hasScheduleKeyword) {
      continue;
    }
    if (!mentions2027 && matchedCompetitions.length === 0) {
      continue;
    }
    // Require 2027 context OR Copinha/Paulistão schedule announcement (avoid 2026 final wrap-ups)
    if (!mentions2027 && !combined.includes('copinha') && !combined.includes('paulistao')) {
      continue;
    }

    const officialOrg = detectOfficialOrganization(article);
    if (officialOrg) {
      officialUpdateNotices.push({
        id: `official-${article.id}`,
        organization: officialOrg,
        sourceId: article.sourceId,
        sourceName: article.sourceName,
        title: article.title,
        url: article.url,
        publishedAtIso: article.publishedAtIso,
        matchedCompetitions,
        priority: 'official_primary',
      });
    } else {
      informativeReferences.push({
        id: `ref-${article.id}`,
        sourceId: article.sourceId,
        sourceName: article.sourceName,
        title: article.title,
        url: article.url,
        publishedAtIso: article.publishedAtIso,
        matchedCompetitions,
        priority: 'informative_rss',
        disclaimer:
          'Referência jornalística informativa — não substitui comunicados oficiais da FPF, SPFC ou CBF.',
      });
    }
  }

  return {
    officialUpdateNotices: officialUpdateNotices.slice(0, 8),
    informativeReferences: informativeReferences.slice(0, 8),
  };
}

export function selectNextMatches2027(
  matches: AgendaMatch2027[],
  nowMs: number
): {
  nextConfirmedMatch: AgendaMatch2027 | null;
  nextProfessionalMatch: AgendaMatch2027 | null;
  nextSub20Match: AgendaMatch2027 | null;
} {
  const confirmedUpcoming = matches
    .filter(
      (m) =>
        m.confirmationLevel === 'confirmed' &&
        m.kickoffIso !== null &&
        !Number.isNaN(Date.parse(m.kickoffIso)) &&
        Date.parse(m.kickoffIso) >= nowMs - 2 * 60 * 60 * 1000
    )
    .sort((a, b) => Date.parse(a.kickoffIso!) - Date.parse(b.kickoffIso!));

  const nextConfirmedMatch = confirmedUpcoming[0] ?? null;
  const nextSub20Match =
    confirmedUpcoming.find((m) => m.squadCategory === 'sub20') ??
    matches.find((m) => m.squadCategory === 'sub20') ??
    null;

  const nextProfessionalConfirmed =
    confirmedUpcoming.find((m) => m.squadCategory === 'profissional') ?? null;
  const nextProfessionalPartial =
    matches
      .filter((m) => m.squadCategory === 'profissional')
      .sort((a, b) => a.orderIndex - b.orderIndex)[0] ?? null;

  return {
    nextConfirmedMatch,
    nextProfessionalMatch: nextProfessionalConfirmed ?? nextProfessionalPartial,
    nextSub20Match,
  };
}

function extractDateAndTimeFromRawMatch(match: {
  data_hora_realizacao?: string | null;
  data?: string | null;
  data_realizacao?: string | null;
  hora_realizacao?: string | null;
}): { kickoffIso: string | null; dateIso: string | null; timeBrasilia: string | null } {
  if (match.data_realizacao) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(match.data_realizacao.trim());
    if (m) {
      const [, dd, mm, yyyy] = m;
      const dateIso = `${yyyy}-${mm}-${dd}`;
      const timeBrasilia =
        match.hora_realizacao && /^\d{2}:\d{2}$/.test(match.hora_realizacao.trim())
          ? match.hora_realizacao.trim()
          : null;
      const kickoffIso = timeBrasilia ? `${dateIso}T${timeBrasilia}:00-03:00` : null;
      return { kickoffIso, dateIso, timeBrasilia };
    }
  }
  const isoCandidate = match.data_hora_realizacao ?? match.data ?? null;
  if (isoCandidate && !Number.isNaN(Date.parse(isoCandidate))) {
    const datePart = isoCandidate.slice(0, 10);
    const timeMatch = /T(\d{2}:\d{2})/.exec(isoCandidate);
    return {
      kickoffIso: isoCandidate,
      dateIso: /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : null,
      timeBrasilia: timeMatch ? timeMatch[1] : null,
    };
  }
  return { kickoffIso: null, dateIso: null, timeBrasilia: null };
}

async function defaultFetchSecondary2027Fixtures(options?: {
  forceRefresh?: boolean;
}): Promise<SecondaryAgendaFetchResult> {
  const sourceLabel = 'API Dados Futebol (Plano Gratuito — cobertura 2027)';
  if (!process.env.DADOS_FUTEBOL_TOKEN?.trim()) {
    return {
      checked: false,
      has2027Coverage: false,
      sourceLabel,
      fixtures: [],
    };
  }

  const compsRes = await dadosFutebolProvider.requestEndpoint<DadosFutebolRawCompetition[]>(
    'competitions_2027',
    '/campeonatos?temporada=2027',
    AGENDA_2027_TTL_MS.secondaryProbe,
    { forceRefresh: Boolean(options?.forceRefresh), cacheErrors: true }
  );

  if (!compsRes.ok || !Array.isArray(compsRes.data) || compsRes.data.length === 0) {
    return {
      checked: true,
      has2027Coverage: false,
      sourceLabel,
      fixtures: [],
    };
  }

  const targetComps = compsRes.data.filter(
    (c) => mapSecondaryCompetitionId(c.slug, c.nome, Number(c.temporada) || 0) !== null
  );

  if (targetComps.length === 0) {
    return {
      checked: true,
      has2027Coverage: false,
      sourceLabel,
      fixtures: [],
    };
  }

  const fixtures: SecondaryAgendaFixtureCandidate[] = [];
  for (const comp of targetComps) {
    const roundsRes = await dadosFutebolProvider.requestEndpoint<DadosFutebolRawRound[]>(
      `rounds_2027_${comp.id}`,
      `/campeonatos/${comp.id}/rodadas`,
      AGENDA_2027_TTL_MS.standard,
      { forceRefresh: Boolean(options?.forceRefresh), cacheErrors: true }
    );
    if (!roundsRes.ok || !Array.isArray(roundsRes.data)) {
      continue;
    }
    for (const round of roundsRes.data) {
      for (const match of round.partidas ?? []) {
        const homeKey = canonicalizeClubKey(match.time_mandante?.nome ?? '');
        const awayKey = canonicalizeClubKey(match.time_visitante?.nome ?? '');
        if (homeKey !== 'sao-paulo' && awayKey !== 'sao-paulo') {
          continue;
        }
        const parsedTime = extractDateAndTimeFromRawMatch(match);
        fixtures.push({
          externalMatchId: match.id,
          competitionId: comp.id,
          competitionSlug: comp.slug,
          competitionName: comp.nome,
          season: Number(comp.temporada) || 2027,
          homeTeamName: match.time_mandante.nome,
          awayTeamName: match.time_visitante.nome,
          kickoffIso: parsedTime.kickoffIso,
          dateIso: parsedTime.dateIso,
          timeBrasilia: parsedTime.timeBrasilia,
          venueName: match.estadio?.trim() || null,
          statusLabel: match.status || 'aguardando',
        });
      }
    }
  }

  return {
    checked: true,
    has2027Coverage: true,
    sourceLabel,
    fixtures,
  };
}

interface AgendaCacheRecord {
  payload: Agenda2027Payload;
  fetchedAtMs: number;
  expiresAtMs: number;
}

export class Agenda2027Provider {
  private cached: AgendaCacheRecord | null = null;
  private inflight: Promise<Agenda2027Payload> | null = null;
  private lastManualRefreshMs = 0;

  private readonly cacheFilePath: string;
  private readonly now: () => number;
  private readonly fetchSecondary2027: (options?: {
    forceRefresh?: boolean;
  }) => Promise<SecondaryAgendaFetchResult>;
  private readonly getNewsFeed: (options?: { forceRefresh?: boolean }) => Promise<NewsFeedPayload>;

  constructor(options?: {
    cacheFilePath?: string;
    disableDiskCache?: boolean;
    now?: () => number;
    fetchSecondary2027?: (options?: {
      forceRefresh?: boolean;
    }) => Promise<SecondaryAgendaFetchResult>;
    getNewsFeed?: (options?: { forceRefresh?: boolean }) => Promise<NewsFeedPayload>;
  }) {
    this.cacheFilePath = options?.disableDiskCache
      ? ''
      : (options?.cacheFilePath ?? AGENDA_2027_CACHE_FILE);
    this.now = options?.now ?? (() => Date.now());
    this.fetchSecondary2027 = options?.fetchSecondary2027 ?? defaultFetchSecondary2027Fixtures;
    this.getNewsFeed = options?.getNewsFeed ?? ((opts) => newsProvider.getNews(opts));
    this.loadDiskCache();
  }

  private loadDiskCache(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      if (!fs.existsSync(this.cacheFilePath)) {
        return;
      }
      const parsed = JSON.parse(
        fs.readFileSync(this.cacheFilePath, 'utf8')
      ) as AgendaCacheRecord;
      if (
        parsed &&
        parsed.payload?.season === 2027 &&
        typeof parsed.expiresAtMs === 'number' &&
        parsed.expiresAtMs > this.now()
      ) {
        this.cached = parsed;
      }
    } catch {
      // Ignore corrupt cache files
    }
  }

  private persistDiskCache(record: AgendaCacheRecord): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(record), 'utf8');
    } catch {
      // Non-fatal in read-only environments
    }
  }

  private computeTtlMs(nextConfirmedMatch: AgendaMatch2027 | null, nowMs: number): number {
    if (nextConfirmedMatch?.kickoffIso) {
      const kickoffMs = Date.parse(nextConfirmedMatch.kickoffIso);
      if (!Number.isNaN(kickoffMs)) {
        const diffMs = kickoffMs - nowMs;
        if (diffMs >= -3 * 60 * 60 * 1000 && diffMs <= NEAR_MATCH_WINDOW_MS) {
          return AGENDA_2027_TTL_MS.nearMatchWindow;
        }
      }
    }
    return AGENDA_2027_TTL_MS.standard;
  }

  async getAgenda2027(options?: { forceRefresh?: boolean }): Promise<Agenda2027Payload> {
    const nowMs = this.now();
    const forceRequested = Boolean(options?.forceRefresh);
    const withinCooldown = nowMs - this.lastManualRefreshMs < AGENDA_2027_TTL_MS.manualCooldown;

    if (this.cached && this.cached.expiresAtMs > nowMs && (!forceRequested || withinCooldown)) {
      return {
        ...this.cached.payload,
        meta: {
          ...this.cached.payload.meta,
          fromCache: true,
        },
      };
    }

    if (this.inflight) {
      return this.inflight;
    }

    if (forceRequested && !withinCooldown) {
      this.lastManualRefreshMs = nowMs;
    }

    const run = (async (): Promise<Agenda2027Payload> => {
      const generatedAtIso = new Date(nowMs).toISOString();
      const seedMatches = cloneOfficialAgendaMatches2027();
      const competitions = cloneOfficialCompetitions2027();

      // Secondary API check (non-fatal, zero promotion of official status)
      let secondaryResult: SecondaryAgendaFetchResult = {
        checked: false,
        has2027Coverage: false,
        sourceLabel: 'API Dados Futebol (Plano Gratuito — cobertura 2027)',
        fixtures: [],
      };
      try {
        secondaryResult = await this.fetchSecondary2027({
          forceRefresh: forceRequested && !withinCooldown,
        });
      } catch {
        secondaryResult = {
          checked: true,
          has2027Coverage: false,
          sourceLabel: 'API Dados Futebol (indisponível para verificação 2027)',
          fixtures: [],
        };
      }

      const reconciled = reconcileAgendaWithSecondaryFixtures(
        seedMatches,
        secondaryResult.fixtures,
        generatedAtIso
      );

      // Recompute competition counts strictly from reconciled official matches
      for (const comp of competitions) {
        const compMatches = reconciled.matches.filter((m) => m.competitionId === comp.id);
        comp.matchCount = compMatches.length;
        comp.confirmedMatchCount = compMatches.filter(
          (m) => m.confirmationLevel === 'confirmed'
        ).length;
        comp.partialMatchCount = compMatches.filter(
          (m) => m.confirmationLevel === 'partial'
        ).length;
      }

      // Inspect cached RSS feeds strictly separating official notices (FPF/SPFC/CBF) vs informative references
      let officialUpdateNotices: AgendaOfficialNotice[] = [];
      let informativeReferences: AgendaInformativeReference[] = [];
      try {
        const newsPayload = await this.getNewsFeed({ forceRefresh: false });
        if (newsPayload.status === 'ready' && Array.isArray(newsPayload.articles)) {
          const partitioned = partitionAgendaNotices(newsPayload.articles);
          officialUpdateNotices = partitioned.officialUpdateNotices;
          informativeReferences = partitioned.informativeReferences;
        }
      } catch {
        // Non-fatal: official seed remains 100% available
      }

      const selected = selectNextMatches2027(reconciled.matches, nowMs);
      const ttlMs = this.computeTtlMs(selected.nextConfirmedMatch, nowMs);

      const payload: Agenda2027Payload = {
        status: 'ready',
        season: 2027,
        generatedAtIso,
        verifiedAtIso: AGENDA_2027_VERIFIED_AT_ISO,
        competitions,
        matches: reconciled.matches,
        nextConfirmedMatch: selected.nextConfirmedMatch,
        nextProfessionalMatch: selected.nextProfessionalMatch,
        nextSub20Match: selected.nextSub20Match,
        officialUpdateNotices,
        informativeReferences,
        divergences: reconciled.divergences,
        syncStatus: {
          officialSeedActive: true,
          secondaryApiChecked: secondaryResult.checked,
          secondaryApiHas2027Coverage: secondaryResult.has2027Coverage,
          secondaryApiEnrichedMatches: reconciled.enrichedCount,
          secondaryApiSourceLabel: secondaryResult.sourceLabel,
          officialNoticesCount: officialUpdateNotices.length,
          informativeReferencesCount: informativeReferences.length,
          divergencesCount: reconciled.divergences.length,
          lastCheckedAtIso: generatedAtIso,
        },
        meta: {
          fromCache: false,
          cacheTtlMinutes: Math.round(ttlMs / 60_000),
          policySummary:
            'Prioridade oficial (FPF, SPFC e CBF): a API secundária nunca sobrescreve dados oficiais nem promove partidas para confirmadas; notícias jornalísticas ficam separadas como referências informativas.',
        },
      };

      const record: AgendaCacheRecord = {
        payload,
        fetchedAtMs: nowMs,
        expiresAtMs: nowMs + ttlMs,
      };
      this.cached = record;
      this.persistDiskCache(record);

      return payload;
    })();

    this.inflight = run;
    try {
      return await run;
    } finally {
      this.inflight = null;
    }
  }
}

export const agenda2027Provider = new Agenda2027Provider();
