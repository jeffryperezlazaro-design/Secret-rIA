import { CalendarDays, CheckSquare, LayoutGrid } from 'lucide-react';
import { AppView } from '../types/calendar';

interface MobileBottomNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
}

const ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutGrid }> = [
  { id: 'planner', label: 'Planificador', icon: LayoutGrid },
  { id: 'week', label: 'Setmana', icon: CalendarDays },
  { id: 'todo', label: 'Coses a fer', icon: CheckSquare },
];

export function MobileBottomNav({ activeView, onSelectView }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navegació mòbil"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#0E1013]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
    >
      <div className="grid grid-cols-3 h-full">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap px-1 ${
                isActive
                  ? 'text-upf-600 dark:text-upf-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.75} />
              <span className="text-[11px] font-medium leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
