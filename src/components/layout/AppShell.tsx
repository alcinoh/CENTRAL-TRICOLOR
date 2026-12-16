import { RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BRAND_CONFIG } from '../../config/brand';
import { MODULE_BY_ID } from '../../config/navigation';
import type { AutoRefreshState } from '../../hooks/useAutoRefresh';
import type { ModuleId } from '../../types/modules';
import { SpfcCrest } from '../brand/SpfcCrest';
import { TricolorStripe } from '../brand/TricolorStripe';
import { DesktopSidebar } from './DesktopSidebar';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileModuleSheet } from './MobileModuleSheet';

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  syncState: AutoRefreshState;
  isSheetOpen?: boolean;
  onSheetOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

const DESKTOP_QUICK_LINKS: readonly ModuleId[] = [
  'inicio',
  'ao-vivo',
  'jogos',
  'noticias',
  'videos',
];

export function AppShell({
  activeModule,
  onSelectModule,
  syncState,
  isSheetOpen,
  onSheetOpenChange,
  children,
}: AppShellProps) {
  const [internalSheetOpen, setInternalSheetOpen] = useState(false);
  const sheetOpen = isSheetOpen ?? internalSheetOpen;
  const setSheetOpen = (open: boolean) => {
    setInternalSheetOpen(open);
    onSheetOpenChange?.(open);
  };
  const currentModule = MODULE_BY_ID[activeModule];

  const handleSelectModule = (id: ModuleId) => {
    onSelectModule(id);
    setSheetOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <div className="flex min-h-dvh bg-[#09090B] text-[#F4F4F5]">
      <DesktopSidebar
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile compact top app bar (52px height + 64px bottom bar = 116px < 15% of 844px) */}
        <header className="pt-safe sticky top-0 z-30 border-b border-white/10 bg-[#0D0D10]/95 backdrop-blur-md lg:hidden">
          <div className="flex h-[52px] items-center justify-between gap-3 px-4">
            <button
              type="button"
              onClick={() => handleSelectModule('inicio')}
              className="flex min-h-[44px] items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-[#E10600]"
            >
              <SpfcCrest size={26} />
              <span className="font-display-tricolor text-lg font-bold tracking-wide text-white whitespace-nowrap shrink-0">
                {BRAND_CONFIG.appName}
              </span>
            </button>

            <button
              type="button"
              onClick={syncState.triggerManualCheck}
              disabled={syncState.isChecking}
              aria-label={`Atualizar ${currentModule.label}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-[#E10600] whitespace-nowrap"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#E10600] ${
                  syncState.isChecking ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </button>
          </div>
          <TricolorStripe />
        </header>

        {/* Desktop 3-zone top bar */}
        <header className="sticky top-0 z-30 hidden h-16 items-center justify-between gap-8 border-b border-white/10 bg-[#09090B]/90 px-8 backdrop-blur-md lg:flex">
          <span className="text-sm font-semibold text-white whitespace-nowrap shrink-0">
            {currentModule.label}
          </span>

          <nav
            aria-label="Atalhos rápidos"
            className="flex items-center gap-6 text-sm font-medium text-zinc-400"
          >
            {DESKTOP_QUICK_LINKS.map((id) => {
              const mod = MODULE_BY_ID[id];
              const isActive = id === activeModule;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectModule(id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-white underline decoration-[#E10600] decoration-2 underline-offset-8'
                      : 'hover:text-white'
                  }`}
                >
                  {mod.shortLabel}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => handleSelectModule('widget')}
            className={`inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 ${
              activeModule === 'widget'
                ? 'border border-[#E10600]/60 bg-[#E10600]/15 text-white'
                : 'border border-white/15 bg-[#121216] text-white hover:border-[#E10600] hover:bg-[#E10600]'
            }`}
          >
            Widget Android
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
          {children}
        </main>

        <footer className="hidden border-t border-white/8 px-8 py-5 text-xs text-zinc-500 lg:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <span>
              CENTRAL TRICOLOR · São Paulo Futebol Clube · Arquitetura preparada para Android e Jetpack Glance
            </span>
            <span>Etapa 1 — Fundação sem dados simulados</span>
          </div>
        </footer>
      </div>

      <MobileBottomNav
        activeModule={activeModule}
        isSheetOpen={sheetOpen}
        onSelectModule={handleSelectModule}
        onOpenSheet={() => setSheetOpen(true)}
      />

      <MobileModuleSheet
        isOpen={sheetOpen}
        activeModule={activeModule}
        onClose={() => setSheetOpen(false)}
        onSelectModule={handleSelectModule}
      />
    </div>
  );
}
