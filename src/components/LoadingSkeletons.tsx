export function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0E1013] flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div
          className="w-8 h-8 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 dark:border-t-blue-400 animate-spin"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Comprovant la sessió de SecretàrIA…
        </p>
      </div>
    </div>
  );
}

export function TodayViewSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Carregant classes d'avui">
      <div className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60" />
      <div className="h-28 rounded-2xl bg-slate-200/60 dark:bg-slate-800/50" />
      <div className="space-y-3 pt-2">
        <div className="h-4 w-40 rounded bg-slate-200/70 dark:bg-slate-800/60" />
        <div className="h-16 rounded-xl bg-slate-200/50 dark:bg-slate-800/40" />
        <div className="h-16 rounded-xl bg-slate-200/50 dark:bg-slate-800/40" />
        <div className="h-16 rounded-xl bg-slate-200/50 dark:bg-slate-800/40" />
      </div>
    </div>
  );
}

export function WeekViewSkeleton() {
  return (
    <div
      className="h-[520px] rounded-2xl bg-slate-200/60 dark:bg-slate-800/50 animate-pulse"
      aria-busy="true"
      aria-label="Carregant vista setmanal"
    />
  );
}
