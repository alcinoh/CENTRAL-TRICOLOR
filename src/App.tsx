import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveAndroidDeepLink } from './bridge/androidGlanceBridge';
import { attachNativeAndroidRuntime } from './bridge/nativeAndroid';
import { AppShell } from './components/layout/AppShell';
import { useAutoRefresh, type AutoRefreshState } from './hooks/useAutoRefresh';
import { AoVivoModule } from './modules/AoVivoModule';
import { ClassificacaoModule } from './modules/ClassificacaoModule';
import { InicioModule } from './modules/InicioModule';
import { JogosModule } from './modules/JogosModule';
import { NoticiasModule } from './modules/NoticiasModule';
import { OndeAssistirModule } from './modules/OndeAssistirModule';
import { VideosModule } from './modules/VideosModule';
import { WidgetModule } from './modules/WidgetModule';
import { FootballDataProvider, useFootballData } from './providers/FootballDataProvider';
import { MediaDataProvider, useMediaData } from './providers/MediaDataProvider';
import type { ModuleId } from './types/modules';

const FOOTBALL_MODULE_IDS = new Set<ModuleId>([
  'inicio',
  'jogos',
  'ao-vivo',
  'classificacao',
  'onde-assistir',
  'widget',
]);

function getModuleFromLocation(): ModuleId {
  if (typeof window === 'undefined') {
    return 'inicio';
  }
  const hashTarget = window.location.hash.replace(/^#/, '');
  if (hashTarget) {
    return resolveAndroidDeepLink(hashTarget);
  }
  const params = new URLSearchParams(window.location.search);
  return resolveAndroidDeepLink(params.get('modulo'));
}

function AppContent() {
  const [activeModule, setActiveModule] = useState<ModuleId>(getModuleFromLocation);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const activeModuleRef = useRef<ModuleId>(activeModule);
  activeModuleRef.current = activeModule;
  const isSheetOpenRef = useRef<boolean>(isMobileSheetOpen);
  isSheetOpenRef.current = isMobileSheetOpen;

  const baseSyncState = useAutoRefresh(activeModule);
  const { overview, isLoadingOverview, refreshOverview } = useFootballData();
  const { news, isLoadingNews, loadNews, videos, isLoadingVideos, loadVideos } = useMediaData();

  const navigateToModule = useCallback((id: ModuleId) => {
    setIsMobileSheetOpen(false);
    setActiveModule((current) => {
      if (current === id) {
        return current;
      }
      if (typeof window !== 'undefined') {
        const cleanUrl = `${window.location.pathname}#${id}`;
        window.history.pushState(null, '', cleanUrl);
      }
      return id;
    });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      setActiveModule(getModuleFromLocation());
    };
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  useEffect(() => {
    const findCloseablePlayerButton = (): HTMLButtonElement | null =>
      typeof document !== 'undefined'
        ? document.querySelector<HTMLButtonElement>('button[aria-label="Fechar player"]')
        : null;

    return attachNativeAndroidRuntime({
      getActiveModule: () => activeModuleRef.current,
      hasOpenOverlay: () => isSheetOpenRef.current || Boolean(findCloseablePlayerButton()),
      closeTopOverlay: () => {
        if (isSheetOpenRef.current) {
          setIsMobileSheetOpen(false);
          return;
        }
        findCloseablePlayerButton()?.click();
      },
      navigateToModule,
    });
  }, [navigateToModule]);

  // Respectful periodic check: frequent football polling runs ONLY on Ao Vivo
  useEffect(() => {
    if (!baseSyncState.autoRefreshEnabled) {
      return;
    }
    if (activeModule === 'ao-vivo') {
      const intervalMs = overview?.live.isLive ? 90_000 : 300_000;
      const timer = window.setInterval(() => {
        void refreshOverview(false, { includeLive: true });
      }, intervalMs);
      return () => window.clearInterval(timer);
    }
    if (activeModule === 'noticias') {
      const timer = window.setInterval(() => {
        void loadNews(false);
      }, 900_000);
      return () => window.clearInterval(timer);
    }
    if (activeModule === 'videos') {
      const timer = window.setInterval(() => {
        void loadVideos(false);
      }, 1_500_000);
      return () => window.clearInterval(timer);
    }
  }, [
    activeModule,
    baseSyncState.autoRefreshEnabled,
    overview?.live.isLive,
    refreshOverview,
    loadNews,
    loadVideos,
  ]);

  const handleSelectModule = useCallback(
    (id: ModuleId) => {
      navigateToModule(id);
    },
    [navigateToModule]
  );

  const handleFootballManualRefresh = useCallback(() => {
    void refreshOverview(true, { includeLive: activeModule === 'ao-vivo' });
  }, [refreshOverview, activeModule]);

  const handleNewsManualRefresh = useCallback(() => {
    void loadNews(true);
  }, [loadNews]);

  const handleVideosManualRefresh = useCallback(() => {
    void loadVideos(true);
  }, [loadVideos]);

  const activeSyncState: AutoRefreshState = useMemo(() => {
    if (FOOTBALL_MODULE_IDS.has(activeModule)) {
      return {
        ...baseSyncState,
        isChecking: isLoadingOverview,
        lastCheckedAtIso: overview?.meta.fetchedAtIso ?? baseSyncState.lastCheckedAtIso,
        triggerManualCheck: handleFootballManualRefresh,
      };
    }
    if (activeModule === 'noticias') {
      return {
        ...baseSyncState,
        isChecking: isLoadingNews,
        lastCheckedAtIso: news?.fetchedAtIso ?? baseSyncState.lastCheckedAtIso,
        triggerManualCheck: handleNewsManualRefresh,
      };
    }
    if (activeModule === 'videos') {
      return {
        ...baseSyncState,
        isChecking: isLoadingVideos,
        lastCheckedAtIso: videos?.fetchedAtIso ?? baseSyncState.lastCheckedAtIso,
        triggerManualCheck: handleVideosManualRefresh,
      };
    }
    return baseSyncState;
  }, [
    activeModule,
    baseSyncState,
    isLoadingOverview,
    overview?.meta.fetchedAtIso,
    handleFootballManualRefresh,
    isLoadingNews,
    news?.fetchedAtIso,
    handleNewsManualRefresh,
    isLoadingVideos,
    videos?.fetchedAtIso,
    handleVideosManualRefresh,
  ]);

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'inicio':
        return <InicioModule onNavigate={handleSelectModule} syncState={activeSyncState} />;
      case 'noticias':
        return <NoticiasModule syncState={activeSyncState} />;
      case 'videos':
        return <VideosModule syncState={activeSyncState} />;
      case 'jogos':
        return <JogosModule syncState={activeSyncState} />;
      case 'ao-vivo':
        return <AoVivoModule syncState={activeSyncState} />;
      case 'onde-assistir':
        return <OndeAssistirModule syncState={activeSyncState} />;
      case 'classificacao':
        return <ClassificacaoModule syncState={activeSyncState} />;
      case 'widget':
        return <WidgetModule syncState={activeSyncState} />;
    }
  };

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={handleSelectModule}
      syncState={activeSyncState}
      isSheetOpen={isMobileSheetOpen}
      onSheetOpenChange={setIsMobileSheetOpen}
    >
      {renderActiveModule()}
    </AppShell>
  );
}

export default function App() {
  return (
    <FootballDataProvider>
      <MediaDataProvider>
        <AppContent />
      </MediaDataProvider>
    </FootballDataProvider>
  );
}
