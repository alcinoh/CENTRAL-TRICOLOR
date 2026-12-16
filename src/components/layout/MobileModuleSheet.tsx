import { ChevronRight, X } from 'lucide-react';
import { useEffect } from 'react';
import { MODULES } from '../../config/navigation';
import type { ModuleId } from '../../types/modules';
import { ModuleIcon } from './ModuleIcon';

interface MobileModuleSheetProps {
  isOpen: boolean;
  activeModule: ModuleId;
  onClose: () => void;
  onSelectModule: (id: ModuleId) => void;
}

export function MobileModuleSheet({
  isOpen,
  activeModule,
  onClose,
  onSelectModule,
}: MobileModuleSheetProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      id="mobile-modules-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Todos os módulos da Central Tricolor"
      className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden"
    >
      <button
        type="button"
        aria-label="Fechar menu de módulos"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      <div className="relative z-10 max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#121216] px-4 pb-8 pt-3">
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-zinc-700"
        />

        <div className="mb-4 flex items-center justify-between px-2">
          <div>
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Módulos da Central
            </h2>
            <p className="text-xs text-zinc-400">
              Acesso direto a todas as áreas do São Paulo FC
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#19191F] text-zinc-300 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <ul className="divide-y divide-white/8">
          {MODULES.map((mod) => {
            const isActive = mod.id === activeModule;
            return (
              <li key={mod.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectModule(mod.id);
                    onClose();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[60px] w-full items-center gap-3.5 px-2 py-3 text-left transition-colors ${
                    isActive ? 'text-white' : 'text-zinc-200 hover:text-white'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      isActive
                        ? 'border-[#E10600]/60 bg-[#E10600]/15 text-[#E10600]'
                        : 'border-white/10 bg-[#19191F] text-zinc-400'
                    }`}
                  >
                    <ModuleIcon moduleId={mod.id} className="h-5 w-5" />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {mod.label}
                    </span>
                    <span className="block truncate text-xs text-zinc-400">
                      {mod.subtitle}
                    </span>
                  </span>

                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-zinc-500"
                    aria-hidden="true"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
