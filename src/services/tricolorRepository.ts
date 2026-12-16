import {
  BROADCAST_PLATFORMS,
  COMPETITIONS,
  LIVE_STATS_SCHEMA,
  NEWS_SOURCES,
  VIDEO_CHANNELS,
} from '../config/sources';
import type {
  BroadcastCategoryId,
  BroadcastPlatformConfig,
  CompetitionConfig,
  CompetitionId,
  DataEnvelope,
  LiveMatchSnapshot,
  MatchFixture,
  NewsArticle,
  NewsCategoryId,
  NewsSourceConfig,
  StandingsRow,
  VideoChannelConfig,
  VideoChannelId,
  VideoItem,
} from '../types/domain';
import { createAwaitingIntegrationEnvelope } from './dataClient';

export function getNewsFeed(checkedAtIso: string | null = null): DataEnvelope<NewsArticle[]> {
  return createAwaitingIntegrationEnvelope(
    [],
    'Fontes editoriais configuradas (RSS / API)',
    'Nenhuma notícia carregada. Aguardando integração com feeds oficiais e portais esportivos.',
    checkedAtIso
  );
}

export function filterNewsSources(
  category: NewsCategoryId,
  query = ''
): NewsSourceConfig[] {
  const normalizedQuery = query.trim().toLowerCase();
  return NEWS_SOURCES.filter((source) => {
    const matchesCategory = category === 'todas' || source.category === category;
    if (!matchesCategory) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      source.name.toLowerCase().includes(normalizedQuery) ||
      source.scope.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function getVideoFeed(checkedAtIso: string | null = null): DataEnvelope<VideoItem[]> {
  return createAwaitingIntegrationEnvelope(
    [],
    'YouTube Data API / RSS dos canais configurados',
    'Nenhum vídeo carregado. Aguardando integração com SPFCTV, Nicola, Gabriel Sá, UOL e ESPN.',
    checkedAtIso
  );
}

export function filterVideoChannels(channelId: VideoChannelId): VideoChannelConfig[] {
  if (channelId === 'todos') {
    return [...VIDEO_CHANNELS];
  }
  return VIDEO_CHANNELS.filter((channel) => channel.id === channelId);
}

export function getMatchesFeed(
  competitionId: CompetitionId,
  checkedAtIso: string | null = null
): DataEnvelope<MatchFixture[]> {
  const competitionName =
    competitionId === 'todos'
      ? 'todas as competições'
      : COMPETITIONS.find((c) => c.id === competitionId)?.name ?? competitionId;

  return createAwaitingIntegrationEnvelope(
    [],
    'API de calendário e partidas do SPFC',
    `Jogos de ${competitionName} indisponíveis no momento. Aguardando integração de dados esportivos.`,
    checkedAtIso
  );
}

export function getLiveMatchSnapshot(
  checkedAtIso: string | null = null
): DataEnvelope<LiveMatchSnapshot> {
  return createAwaitingIntegrationEnvelope(
    {
      fixture: null,
      elapsedMinutes: null,
      periodLabel: null,
      events: [],
      stats: LIVE_STATS_SCHEMA.map((metric) => ({
        key: metric.key,
        label: metric.label,
        spfcValue: null,
        opponentValue: null,
      })),
    },
    'Serviço de tempo real (placar, lances e estatísticas)',
    'Nenhuma transmissão de dados em tempo real ativa. Aguardando integração do provedor ao vivo.',
    checkedAtIso
  );
}

export function filterBroadcastPlatforms(
  category: BroadcastCategoryId
): BroadcastPlatformConfig[] {
  if (category === 'todos') {
    return [...BROADCAST_PLATFORMS];
  }
  return BROADCAST_PLATFORMS.filter((platform) => platform.category === category);
}

export function getStandingsTable(
  competitionId: Exclude<CompetitionId, 'todos'>,
  checkedAtIso: string | null = null
): DataEnvelope<StandingsRow[]> {
  const competition = COMPETITIONS.find((c) => c.id === competitionId);
  const label = competition ? competition.name : competitionId;
  return createAwaitingIntegrationEnvelope(
    [],
    `Tabela — ${label}`,
    `Classificação de ${label} indisponível no momento. Aguardando integração oficial da competição.`,
    checkedAtIso
  );
}

export type StandingsCompetitionConfig = CompetitionConfig & {
  id: 'brasileirao' | 'libertadores' | 'paulistao';
  standingsSupported: true;
};

export function getStandingsCompetitions(): StandingsCompetitionConfig[] {
  return COMPETITIONS.filter(
    (c): c is StandingsCompetitionConfig =>
      c.standingsSupported &&
      (c.id === 'brasileirao' || c.id === 'libertadores' || c.id === 'paulistao')
  );
}
