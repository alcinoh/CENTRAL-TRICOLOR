import type { ModuleDefinition, ModuleId } from '../types/modules';

export const MODULES: readonly ModuleDefinition[] = [
  {
    id: 'inicio',
    label: 'Início',
    shortLabel: 'Início',
    title: 'Central Tricolor',
    subtitle: 'Resumo geral do São Paulo Futebol Clube',
    group: 'principal',
    androidDeepLink: 'centraltricolor://inicio',
    showInMobileBar: true,
    plannedIntegration: 'API Dados Futebol 2026 (gratuito), feeds RSS oficiais e YouTube Atom',
  },
  {
    id: 'ao-vivo',
    label: 'Ao vivo',
    shortLabel: 'Ao vivo',
    title: 'Partida ao vivo',
    subtitle: 'Placar e status em tempo real de jogos do São Paulo FC',
    group: 'principal',
    androidDeepLink: 'centraltricolor://ao-vivo',
    showInMobileBar: true,
    plannedIntegration: 'API Dados Futebol (/v1/partidas/ao-vivo · plano gratuito)',
  },
  {
    id: 'jogos',
    label: 'Jogos',
    shortLabel: 'Jogos',
    title: 'Calendário e jogos',
    subtitle: 'Próximos confrontos, agenda completa e resultados da temporada',
    group: 'principal',
    androidDeepLink: 'centraltricolor://jogos',
    showInMobileBar: true,
    plannedIntegration: 'API Dados Futebol 2026 (cache 24h em campeonato encerrado) + histórico 2024 separado',
  },
  {
    id: 'noticias',
    label: 'Notícias',
    shortLabel: 'Notícias',
    title: 'Últimas notícias',
    subtitle: 'Cobertura do futebol profissional, mercado, Cotia e bastidores',
    group: 'conteudo',
    androidDeepLink: 'centraltricolor://noticias',
    showInMobileBar: true,
    plannedIntegration: 'Feeds RSS públicos gratuitos (SPFC Oficial, ge.globo, UOL e CONMEBOL)',
  },
  {
    id: 'videos',
    label: 'Vídeos',
    shortLabel: 'Vídeos',
    title: 'Vídeos Tricolores',
    subtitle: 'SPFCTV, Jorge Nicola, Gabriel Sá, UOL Esporte e ESPN Brasil',
    group: 'conteudo',
    androidDeepLink: 'centraltricolor://videos',
    showInMobileBar: false,
    plannedIntegration: 'Feeds Atom públicos do YouTube + player integrado oficial (YouTube IFrame)',
  },
  {
    id: 'onde-assistir',
    label: 'Onde assistir',
    shortLabel: 'Assistir',
    title: 'Onde assistir',
    subtitle: 'Guia de transmissão em TV aberta, TV fechada, streaming e YouTube',
    group: 'conteudo',
    androidDeepLink: 'centraltricolor://onde-assistir',
    showInMobileBar: false,
    plannedIntegration: 'Referência 2026 + player preparado para transmissões gratuitas oficiais autorizadas',
  },
  {
    id: 'classificacao',
    label: 'Classificação',
    shortLabel: 'Tabela',
    title: 'Classificação',
    subtitle: 'Tabelas atualizadas dos campeonatos disputados pelo SPFC',
    group: 'principal',
    androidDeepLink: 'centraltricolor://classificacao',
    showInMobileBar: false,
    plannedIntegration: 'API Dados Futebol 2026 (cache 24h em campeonato encerrado) + histórico 2024 separado',
  },
  {
    id: 'widget',
    label: 'Widget Android',
    shortLabel: 'Widget',
    title: 'Widget Android',
    subtitle: 'Arquitetura e contrato de sincronização para Jetpack Glance (Kotlin)',
    group: 'conteudo',
    androidDeepLink: 'centraltricolor://widget',
    showInMobileBar: false,
    plannedIntegration: 'Ponte nativa Android WorkManager + Jetpack Glance com snapshot real 2026',
  },
] as const;

export const MODULE_BY_ID: Record<ModuleId, ModuleDefinition> = MODULES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ModuleId, ModuleDefinition>
);

export const MOBILE_BAR_MODULE_IDS: readonly ModuleId[] = [
  'inicio',
  'noticias',
  'jogos',
  'ao-vivo',
];
