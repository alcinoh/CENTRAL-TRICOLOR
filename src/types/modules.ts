export type ModuleId =
  | 'inicio'
  | 'noticias'
  | 'videos'
  | 'jogos'
  | 'ao-vivo'
  | 'onde-assistir'
  | 'classificacao'
  | 'widget';

export type NavigationGroup = 'principal' | 'conteudo';

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  group: NavigationGroup;
  androidDeepLink: string;
  showInMobileBar: boolean;
  plannedIntegration: string;
}
