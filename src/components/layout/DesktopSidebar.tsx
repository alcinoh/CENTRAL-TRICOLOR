import { BRAND_CONFIG } from '../../config/brand';
import { MODULES } from '../../config/navigation';
import type { ModuleId } from '../../types/modules';
import { SpfcCrest } from '../brand/SpfcCrest';
import { TricolorStripe } from '../brand/TricolorStripe';
import { ModuleIcon } from './ModuleIcon';

interface DesktopSidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
}

export function DesktopSidebar({
  activeModule,
  onSelectModule,
}: DesktopSidebarProps) {
  const principalModules = MODULES.filter((m) => m.group === 'principal');
  const contentModules = MODULES.filter((m) => m.group === 'conteudo');

  return (
    <aside
      aria-label="Navegação principal"
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-white/10 lg:bg-[#0D0D10]"
    >
      <div className="flex h-16 items-center gap-3 px-5">
        <button
          type="button"
          onClick={() => onSelectModule('inicio')}
          className="flex items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600]"
        >
          <SpfcCrest size={34} />
          <span className="font-display-tricolor text-xl font-bold tracking-wide text-white whitespace-nowrap shrink-0">
            {BRAND_CONFIG.appName}
          </span>
        </button>
      </div>

      <TricolorStripe />

      <nav className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
        <div>
          <p className="mb-2 px-3 text-xs font-medium text-zinc-500">
            Futebol
          </p>
          <ul className="space-y-1">
            {principalModules.map((mod) => {
              const isActive = mod.id === activeModule;
              return (
                <li key={mod.id}>
                  <button
                    type="button"
                    onClick={() => onSelectModule(mod.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600] whitespace-nowrap ${
                      isActive
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <ModuleIcon
                      moduleId={mod.id}
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? 'text-[#E10600]' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{mod.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <p className="mb-2 px-3 text-xs font-medium text-zinc-500">
            Conteúdo e Android
          </p>
          <ul className="space-y-1">
            {contentModules.map((mod) => {
              const isActive = mod.id === activeModule;
              return (
                <li key={mod.id}>
                  <button
                    type="button"
                    onClick={() => onSelectModule(mod.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600] whitespace-nowrap ${
                      isActive
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <ModuleIcon
                      moduleId={mod.id}
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? 'text-[#E10600]' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{mod.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      <div className="border-t border-white/10 px-5 py-4 text-xs text-zinc-500">
        <p className="font-medium text-zinc-300">{BRAND_CONFIG.clubFullName}</p>
        <p className="mt-0.5 text-zinc-500">Fundação · Pronto para APK</p>
      </div>
    </aside>
  );
}
