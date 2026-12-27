import { LogOut, Moon, Settings, Sun } from 'lucide-react';
import { AppView, ThemeMode } from '../types/calendar';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onOpenSettings: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'planner', label: 'Planificador' },
  { id: 'week', label: 'Setmana' },
  { id: 'todo', label: 'Coses a fer' },
];

export function Header({
  activeView,
  onSelectView,
  onOpenSettings,
  theme,
  onToggleTheme,
  onLogout,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-14 bg-white dark:bg-[#14161A] border-t-[3px] border-t-upf-600 border-b border-[#DDE1E6] dark:border-[#2A2F38]">
      <div className="max-w-5xl mx-auto px-4 h-full flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => onSelectView('planner')}
          className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#1F242B] dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-upf-600 rounded-md"
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-5 rounded-[2px] bg-upf-600 shrink-0"
          />
          <span>SecretàrIA</span>
        </button>

        <nav
          aria-label="Navegació principal"
          className="hidden md:flex items-center gap-7 h-full"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-upf-700 dark:text-upf-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#1F242B] dark:hover:text-slate-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-upf-600 dark:bg-upf-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Ajustos"
            title="Ajustos i avisos"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Activa mode clar' : 'Activa mode fosc'}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Tanca la sessió"
            className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Surt</span>
          </button>
        </div>
      </div>
    </header>
  );
}
