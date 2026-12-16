import { Menu } from 'lucide-react';
import { MOBILE_BAR_MODULE_IDS, MODULE_BY_ID } from '../../config/navigation';
import type { ModuleId } from '../../types/modules';
import { ModuleIcon } from './ModuleIcon';

interface MobileBottomNavProps {
  activeModule: ModuleId;
  isSheetOpen: boolean;
  onSelectModule: (id: ModuleId) => void;
  onOpenSheet: () => void;
}

export function MobileBottomNav({
  activeModule,
  isSheetOpen,
  onSelectModule,
  onOpenSheet,
}: MobileBottomNavProps) {
  const isOverflowModuleActive = !MOBILE_BAR_MODULE_IDS.includes(activeModule);

  return (
    <nav
      aria-label="Navegação inferior Android"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#0D0D10]/95 backdrop-blur-md pb-safe lg:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-center">
        {MOBILE_BAR_MODULE_IDS.map((id) => {
          const mod = MODULE_BY_ID[id];
          const isActive = activeModule === id && !isSheetOpen;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectModule(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E10600] ${
                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ModuleIcon
                moduleId={id}
                className={`h-5 w-5 ${isActive ? 'text-[#E10600]' : 'text-current'}`}
              />
              <span className="text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
                {mod.shortLabel}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenSheet}
          aria-expanded={isSheetOpen}
          aria-controls="mobile-modules-sheet"
          aria-label="Abrir todos os módulos"
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E10600] ${
            isSheetOpen || isOverflowModuleActive
              ? 'text-white'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Menu
            className={`h-5 w-5 ${
              isSheetOpen || isOverflowModuleActive ? 'text-[#E10600]' : 'text-current'
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
            Mais
          </span>
        </button>
      </div>
    </nav>
  );
}
