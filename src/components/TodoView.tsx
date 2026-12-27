import { ClipboardEvent, FormEvent, useMemo, useState } from 'react';
import { Check, GraduationCap, Plus, Trash2, User } from 'lucide-react';
import { ReminderItem, TodoScope } from '../types/calendar';
import { inferReminderScope } from '../services/remindersStorage';

interface TodoViewProps {
  reminders: ReminderItem[];
  onAddTodo: (text: string, scope: TodoScope) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onClearCompleted: (scope: TodoScope) => void;
}

interface NotepadSectionProps {
  scope: TodoScope;
  title: string;
  placeholder: string;
  emptyText: string;
  items: ReminderItem[];
  accentClass: string;
  icon: typeof GraduationCap;
  onAdd: (text: string, scope: TodoScope) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onClearCompleted: (scope: TodoScope) => void;
}

function NotepadSection({
  scope,
  title,
  placeholder,
  emptyText,
  items,
  accentClass,
  icon: Icon,
  onAdd,
  onToggle,
  onDelete,
  onClearCompleted,
}: NotepadSectionProps) {
  const [draft, setDraft] = useState('');

  // Pendents primer i fetes al final per mantenir el bloc de notes endreçat
  const sortedItems = useMemo(
    () =>
      [...items].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [items]
  );

  const pendingCount = items.filter((item) => !item.completed).length;
  const completedCount = items.length - pendingCount;

  const submitLines = (raw: string) => {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    // Afegim de baix a dalt perquè l'ordre enganxat es mantingui igual
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      onAdd(lines[i], scope);
    }
    setDraft('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitLines(draft);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (text.includes('\n')) {
      e.preventDefault();
      submitLines(text);
    }
  };

  return (
    <section
      aria-label={`Bloc de notes: ${title}`}
      className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col overflow-hidden"
    >
      {/* Capçalera de secció */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${accentClass}`}
          >
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => onClearCompleted(scope)}
              className="min-h-[30px] px-2 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              Neteja fetes ({completedCount})
            </button>
          )}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {pendingCount} {pendingCount === 1 ? 'pendent' : 'pendents'}
          </span>
        </div>
      </div>

      {/* Formulari per afegir una línia nova */}
      <form
        onSubmit={handleSubmit}
        className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={handlePaste}
          placeholder={placeholder}
          aria-label={`Afegeix una tasca a ${title}`}
          className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label={`Afegeix a ${title}`}
          className="min-h-[42px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Afegeix</span>
        </button>
      </form>

      {/* Línies del bloc de notes (una tasca per línia) */}
      <div className="flex-1">
        {sortedItems.length === 0 ? (
          <p className="px-4 sm:px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
            {emptyText}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {sortedItems.map((item) => (
              <li
                key={item.id}
                className="px-4 sm:px-5 py-2.5 flex items-center gap-3 min-h-[48px] hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onToggle(item.id)}
                  aria-label={
                    item.completed
                      ? `Marca «${item.text}» com a pendent`
                      : `Marca «${item.text}» com a fet`
                  }
                  aria-pressed={item.completed}
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    item.completed
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 hover:border-indigo-500 bg-white dark:bg-slate-900'
                  }`}
                >
                  {item.completed && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>

                <button
                  type="button"
                  onClick={() => onToggle(item.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                >
                  <p
                    className={`text-sm leading-snug break-words ${
                      item.completed
                        ? 'text-slate-400 dark:text-slate-500 line-through'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {item.text}
                  </p>
                  {item.dueDate && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Data límit: {item.dueDate}
                    </p>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label={`Elimina «${item.text}»`}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function TodoView({
  reminders,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearCompleted,
}: TodoViewProps) {
  const { uniItems, personalItems } = useMemo(() => {
    const uni: ReminderItem[] = [];
    const personal: ReminderItem[] = [];
    for (const item of reminders) {
      if (inferReminderScope(item) === 'uni') {
        uni.push(item);
      } else {
        personal.push(item);
      }
    }
    return { uniItems: uni, personalItems: personal };
  }, [reminders]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Coses a fer
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Bloc de notes separat per apuntar una feina o deure a cada línia, marcar-les com a fetes i eliminar-les.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <NotepadSection
          scope="uni"
          title="Universitat"
          placeholder="Ex: Acabar PAC 2 de Macroeconomia..."
          emptyText="Cap feina o deure universitari apuntat."
          items={uniItems}
          accentClass="bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
          icon={GraduationCap}
          onAdd={onAddTodo}
          onToggle={onToggleTodo}
          onDelete={onDeleteTodo}
          onClearCompleted={onClearCompleted}
        />

        <NotepadSection
          scope="personal"
          title="Personal"
          placeholder="Ex: Comprar llibreta nova, demanar cita..."
          emptyText="Cap tasca personal apuntada."
          items={personalItems}
          accentClass="bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
          icon={User}
          onAdd={onAddTodo}
          onToggle={onToggleTodo}
          onDelete={onDeleteTodo}
          onClearCompleted={onClearCompleted}
        />
      </div>
    </div>
  );
}
