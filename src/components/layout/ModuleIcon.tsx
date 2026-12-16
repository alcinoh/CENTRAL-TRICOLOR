import {
  CalendarDays,
  Home,
  LayoutGrid,
  Newspaper,
  PlaySquare,
  Radio,
  Trophy,
  Tv,
} from 'lucide-react';
import type { ModuleId } from '../../types/modules';

interface ModuleIconProps {
  moduleId: ModuleId;
  className?: string;
}

export function ModuleIcon({ moduleId, className = 'h-5 w-5' }: ModuleIconProps) {
  switch (moduleId) {
    case 'inicio':
      return <Home className={className} aria-hidden="true" />;
    case 'noticias':
      return <Newspaper className={className} aria-hidden="true" />;
    case 'videos':
      return <PlaySquare className={className} aria-hidden="true" />;
    case 'jogos':
      return <CalendarDays className={className} aria-hidden="true" />;
    case 'ao-vivo':
      return <Radio className={className} aria-hidden="true" />;
    case 'onde-assistir':
      return <Tv className={className} aria-hidden="true" />;
    case 'classificacao':
      return <Trophy className={className} aria-hidden="true" />;
    case 'widget':
      return <LayoutGrid className={className} aria-hidden="true" />;
  }
}
