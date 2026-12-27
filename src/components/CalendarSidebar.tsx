import { Check, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { CalendarItem } from '../types/calendar';

interface CalendarSidebarProps {
  calendars: CalendarItem[];
  selectedIds: string[];
  onToggleCalendar: (id: string) => void;
  onSelectOnlyUniversity: () => void;
  onSelectAll: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  userEmail?: string | null;
  timeZone: string;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  compactModalMode?: boolean;
}

export function CalendarSidebar({
  calendars,
  selectedIds,
  onToggleCalendar,
  onSelectOnlyUniversity,
  onSelectAll,
  onRefresh,
  isRefreshing,
  userEmail,
  timeZone,
  isMobileOpen,
  onCloseMobile,
  compactModalMode = false,
}: CalendarSidebarProps) {
  const hasUniversity = calendars.some((c) => c.isUniversity);
  const allSelected = calendars.length > 0 && selectedIds.length === calendars.length;

  const content = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Calendaris
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {selectedIds.length} de {calendars.length} actius
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Actualitza calendaris"
            title="Actualitza"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tanca panell de calendaris"
            className={`${compactModalMode ? '' : 'lg:hidden '}min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filtres ràpids */}
      {calendars.length > 1 && (
        <div className="flex items-center gap-3 py-3 text-xs border-b border-slate-100 dark:border-slate-800/70">
          {hasUniversity && (
            <button
              type="button"
              onClick={onSelectOnlyUniversity}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Només universitat
            </button>
          )}
          <button
            type="button"
            onClick={onSelectAll}
            className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:underline whitespace-nowrap cursor-pointer"
          >
            {allSelected ? 'Desselecciona' : 'Mostra tots'}
          </button>
        </div>
      )}

      {/* Llista de calendaris */}
      <div className="flex-1 overflow-y-auto subtle-scroll py-3 space-y-1">
        {calendars.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            No s&apos;ha trobat cap calendari al teu compte.
          </p>
        ) : (
          calendars.map((calendar) => {
            const isSelected = selectedIds.includes(calendar.id);
            return (
              <button
                key={calendar.id}
                type="button"
                onClick={() => onToggleCalendar(calendar.id)}
                className="w-full min-h-[44px] flex items-center gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-pressed={isSelected}
              >
                <span
                  className="w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors border"
                  style={{
                    backgroundColor: isSelected ? calendar.backgroundColor : 'transparent',
                    borderColor: calendar.backgroundColor,
                  }}
                >
                  {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {calendar.summary}
                  </div>
                  {(calendar.isUniversity || calendar.primary) && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {[
                        calendar.isUniversity ? 'Universitat' : null,
                        calendar.primary ? 'Principal' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Peu informatiu discret */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-slate-500 dark:text-slate-400">
        {userEmail && <p className="truncate font-medium text-slate-700 dark:text-slate-300">{userEmail}</p>}
        <p className="truncate">Zona horària: {timeZone}</p>
        <p>Permís: només lectura</p>
      </div>
    </div>
  );

  return (
    <>
      {!compactModalMode && (
        <aside className="hidden lg:block w-64 xl:w-72 shrink-0">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-hidden flex flex-col">
            {content}
          </div>
        </aside>
      )}

      {isMobileOpen && (
        <div className={`${compactModalMode ? '' : 'lg:hidden '}fixed inset-0 z-50 flex`}>
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-80 max-w-[85vw] h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 p-5 shadow-xl animate-drawer-in">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

interface CalendarFilterTriggerProps {
  selectedCount: number;
  totalCount: number;
  onClick: () => void;
}

export function CalendarFilterTrigger({
  selectedCount,
  totalCount,
  onClick,
}: CalendarFilterTriggerProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="lg:hidden min-h-[40px] px-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      <SlidersHorizontal className="w-4 h-4" />
      <span>Calendaris</span>
      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
        {selectedCount}/{totalCount}
      </span>
    </button>
  );
}
