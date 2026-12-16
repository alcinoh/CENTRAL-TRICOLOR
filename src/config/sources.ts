import type {
  BroadcastCategoryId,
  BroadcastPlatformConfig,
  CompetitionConfig,
  NewsCategoryId,
  NewsSourceConfig,
  StandingsZoneRule,
  VideoChannelConfig,
} from '../types/domain';

export const NEWS_CATEGORIES: readonly { id: NewsCategoryId; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'profissional', label: 'Profissional' },
  { id: 'mercado', label: 'Mercado' },
  { id: 'base', label: 'Base e Cotia' },
  { id: 'clube', label: 'Clube' },
];

export const NEWS_SOURCES: readonly NewsSourceConfig[] = [
  {
    id: 'spfc-oficial',
    name: 'São Paulo FC Oficial',
    scope: 'Comunicados oficiais, notas de treino, departamento médico e elenco',
    category: 'clube',
    integrationMethod: 'RSS / Feed oficial',
  },
  {
    id: 'ge-spfc',
    name: 'ge.globo — São Paulo',
    scope: 'Cobertura diária do CT da Barra Funda, escalações e jogos',
    category: 'profissional',
    integrationMethod: 'Feed editorial',
  },
  {
    id: 'uol-spfc',
    name: 'UOL Esporte — SPFC',
    scope: 'Bastidores, análises, mercado da bola e cobertura de partidas',
    category: 'mercado',
    integrationMethod: 'Feed editorial',
  },
  {
    id: 'espn-spfc',
    name: 'ESPN Brasil — São Paulo',
    scope: 'Reportagens, coletivas e cobertura de competições continentais',
    category: 'profissional',
    integrationMethod: 'Feed editorial',
  },
  {
    id: 'cotia-base',
    name: 'Made in Cotia — Base SPFC',
    scope: 'Sub-20, Sub-17, Copinha e integração de atletas ao profissional',
    category: 'base',
    integrationMethod: 'Feed oficial / RSS',
  },
];

export const VIDEO_CHANNELS: readonly VideoChannelConfig[] = [
  {
    id: 'spfctv',
    name: 'SPFCTV',
    handle: '@SPFCTV',
    editorialFocus: 'Canal oficial do clube: bastidores, treinos, coletivas e jogos da base',
    isOfficial: true,
    platform: 'YouTube',
  },
  {
    id: 'nicola',
    name: 'Canal do Nicola',
    handle: 'Jorge Nicola',
    editorialFocus: 'Apurações de mercado, negociações e bastidores do São Paulo',
    isOfficial: false,
    platform: 'YouTube',
  },
  {
    id: 'gabriel-sa',
    name: 'Gabriel Sá',
    handle: 'Gabriel Sá',
    editorialFocus: 'Cobertura setorista diária do SPFC, pré-jogo, pós-jogo e notícias',
    isOfficial: false,
    platform: 'YouTube',
  },
  {
    id: 'uol',
    name: 'UOL Esporte',
    handle: 'UOL Esporte',
    editorialFocus: 'Debates, análises táticas e cortes sobre o Tricolor',
    isOfficial: false,
    platform: 'YouTube',
  },
  {
    id: 'espn',
    name: 'ESPN Brasil',
    handle: 'ESPN Brasil',
    editorialFocus: 'Resenha, melhores momentos e cobertura da Libertadores e Brasileirão',
    isOfficial: false,
    platform: 'YouTube',
  },
];

export const COMPETITIONS: readonly CompetitionConfig[] = [
  {
    id: 'brasileirao',
    name: 'Brasileirão Série A',
    shortName: 'Brasileirão',
    format: 'pontos-corridos',
    standingsSupported: true,
  },
  {
    id: 'libertadores',
    name: 'Copa Libertadores',
    shortName: 'Libertadores',
    format: 'grupos-e-mata-mata',
    standingsSupported: true,
  },
  {
    id: 'paulistao',
    name: 'Campeonato Paulista',
    shortName: 'Paulistão',
    format: 'estadual',
    standingsSupported: true,
  },
  {
    id: 'copa-do-brasil',
    name: 'Copa do Brasil',
    shortName: 'Copa do Brasil',
    format: 'mata-mata',
    standingsSupported: false,
  },
];

export const STANDINGS_ZONES: Record<
  Exclude<CompetitionConfig['id'], 'copa-do-brasil'>,
  readonly StandingsZoneRule[]
> = {
  brasileirao: [
    { label: 'Fase de grupos da Libertadores', positions: '1º – 4º', indicatorClass: 'bg-emerald-500' },
    { label: 'Pré-Libertadores', positions: '5º – 6º', indicatorClass: 'bg-sky-500' },
    { label: 'Copa Sul-Americana', positions: '7º – 12º', indicatorClass: 'bg-amber-400' },
    { label: 'Zona de rebaixamento', positions: '17º – 20º', indicatorClass: 'bg-[#E10600]' },
  ],
  libertadores: [
    { label: 'Classificação às oitavas', positions: '1º – 2º', indicatorClass: 'bg-emerald-500' },
    { label: 'Playoffs da Sul-Americana', positions: '3º', indicatorClass: 'bg-amber-400' },
    { label: 'Eliminado', positions: '4º', indicatorClass: 'bg-zinc-600' },
  ],
  paulistao: [
    { label: 'Classificação ao mata-mata', positions: '1º – 2º do grupo', indicatorClass: 'bg-emerald-500' },
    { label: 'Rebaixamento estadual', positions: 'Classificação geral', indicatorClass: 'bg-[#E10600]' },
  ],
};

export const BROADCAST_CATEGORIES: readonly { id: BroadcastCategoryId; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'tv-aberta', label: 'TV aberta' },
  { id: 'tv-fechada', label: 'TV fechada' },
  { id: 'streaming', label: 'Streaming' },
  { id: 'youtube', label: 'YouTube' },
];

export const BROADCAST_PLATFORMS: readonly BroadcastPlatformConfig[] = [
  {
    id: 'tv-globo',
    name: 'TV Globo',
    category: 'tv-aberta',
    categoryLabel: 'TV aberta',
    typicalCompetitions: 'Brasileirão, Copa do Brasil e Libertadores',
  },
  {
    id: 'record',
    name: 'Record TV',
    category: 'tv-aberta',
    categoryLabel: 'TV aberta',
    typicalCompetitions: 'Campeonato Paulista e partidas selecionadas',
  },
  {
    id: 'sportv',
    name: 'SporTV',
    category: 'tv-fechada',
    categoryLabel: 'TV fechada',
    typicalCompetitions: 'Brasileirão e Copa do Brasil',
  },
  {
    id: 'premiere',
    name: 'Premiere',
    category: 'tv-fechada',
    categoryLabel: 'TV fechada',
    typicalCompetitions: 'Brasileirão, Copa do Brasil e Paulistão',
  },
  {
    id: 'espn-tv',
    name: 'ESPN',
    category: 'tv-fechada',
    categoryLabel: 'TV fechada',
    typicalCompetitions: 'Copa Libertadores',
  },
  {
    id: 'prime-video',
    name: 'Amazon Prime Video',
    category: 'streaming',
    categoryLabel: 'Streaming',
    typicalCompetitions: 'Copa do Brasil e Brasileirão',
  },
  {
    id: 'disney-plus',
    name: 'Disney+',
    category: 'streaming',
    categoryLabel: 'Streaming',
    typicalCompetitions: 'Copa Libertadores (sinal ESPN)',
  },
  {
    id: 'paramount-plus',
    name: 'Paramount+',
    category: 'streaming',
    categoryLabel: 'Streaming',
    typicalCompetitions: 'Copa Libertadores',
  },
  {
    id: 'cazetv',
    name: 'CazéTV',
    category: 'youtube',
    categoryLabel: 'YouTube',
    typicalCompetitions: 'Campeonato Paulista e competições licenciadas',
  },
  {
    id: 'spfctv-yt',
    name: 'SPFCTV (YouTube)',
    category: 'youtube',
    categoryLabel: 'YouTube',
    typicalCompetitions: 'Pré-jogo, pós-jogo, coletivas e transmissões da base',
  },
];

export const LIVE_STATS_SCHEMA: readonly { key: string; label: string }[] = [
  { key: 'possession', label: 'Posse de bola' },
  { key: 'shots_total', label: 'Finalizações totais' },
  { key: 'shots_on_target', label: 'Finalizações no gol' },
  { key: 'corners', label: 'Escanteios' },
  { key: 'fouls', label: 'Faltas cometidas' },
  { key: 'yellow_cards', label: 'Cartões amarelos' },
];
