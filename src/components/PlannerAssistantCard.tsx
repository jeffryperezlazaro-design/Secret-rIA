import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ListChecks,
  Mic,
  Pencil,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  CalendarEvent,
  CalendarItem,
  ChatTurn,
  ParsedEventDraft,
  ParsedTaskDraft,
  PendingCalendarEventAction,
  PendingReminderAction,
  ReminderCategory,
  ReminderItem,
  TodoScope,
} from '../types/calendar';
import { inferReminderScope } from '../services/remindersStorage';
import { parseCatalanPlannerInput } from '../utils/catalanEventParser';
import {
  CandidateOption,
  ParsedIntent,
  parseReminderCommand,
} from '../utils/reminderCommandParser';
import { formatTime } from '../utils/dateUtils';

interface PlannerAssistantCardProps {
  writableCalendars: CalendarItem[];
  events: CalendarEvent[];
  reminders: ReminderItem[];
  onRefreshGoogle: () => void;
  isRefreshing: boolean;
  lastStatusText: string;
  onSaveEventToGoogle: (draft: ParsedEventDraft) => Promise<void>;
  onDeleteEventFromGoogle: (event: CalendarEvent) => Promise<void>;
  onRescheduleEventInGoogle: (event: CalendarEvent, newDateIso: string) => Promise<void>;
  onSaveTaskLocal: (draft: ParsedTaskDraft) => void;
  onRestoreReminder: (item: ReminderItem) => void;
  onUpdateReminder: (
    id: string,
    patch: Partial<Pick<ReminderItem, 'text' | 'dueDate' | 'category' | 'scope' | 'completed'>>
  ) => void;
  onDeleteReminder: (id: string) => void;
  timeZone: string;
  needsWriteReauth: boolean;
  onReconnectGoogle: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeCategory(raw: string): ReminderCategory {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('deur') || lower.includes('tasca') || lower.includes('entrega')) return 'deure';
  if (lower.includes('estudi')) return 'estudi';
  if (lower.includes('idea')) return 'idea';
  return 'recordatori';
}

export function PlannerAssistantCard({
  writableCalendars,
  events,
  reminders,
  onRefreshGoogle,
  isRefreshing,
  lastStatusText,
  onSaveEventToGoogle,
  onDeleteEventFromGoogle,
  onRescheduleEventInGoogle,
  onSaveTaskLocal,
  onRestoreReminder,
  onUpdateReminder,
  onDeleteReminder,
  timeZone,
  needsWriteReauth,
  onReconnectGoogle,
}: PlannerAssistantCardProps) {
  const [inputText, setInputText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);

  // Panell directe per editar o eliminar recordatoris existents des d'aquest apartat
  const [showManageReminders, setShowManageReminders] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editScope, setEditScope] = useState<TodoScope>('uni');

  // Reconeixement de veu natiu del navegador (gratuït, compatible amb Safari iOS i Chrome)
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestTranscriptRef = useRef('');
  const lastReminderIdRef = useRef<string | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const lastCandidatesRef = useRef<CandidateOption[]>([]);
  const lastIntentRef = useRef<ParsedIntent | null>(null);
  const lastTargetDateRef = useRef<string | null>(null);

  const writableCalendarIds = useMemo(
    () => new Set(writableCalendars.map((c) => c.id)),
    [writableCalendars]
  );

  const defaultCalendarId =
    writableCalendars.find((c) => c.primary)?.id || writableCalendars[0]?.id || '';

  const sortedReminders = useMemo(
    () =>
      [...reminders].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [reminders]
  );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const processInput = (text: string, isVoice: boolean) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const userTurn: ChatTurn = {
      id: makeId('usr'),
      role: 'user',
      text: trimmed,
      timestamp: new Date(),
      isVoice,
    };

    // Primer comprovem si és una ordre semàntica sobre un recordatori local o un esdeveniment de l'Agenda
    const reminderCmd = parseReminderCommand(trimmed, reminders, new Date(), {
      lastReminderId: lastReminderIdRef.current,
      lastEventId: lastEventIdRef.current,
      lastCandidates: lastCandidatesRef.current,
      lastIntent: lastIntentRef.current,
      lastTargetDate: lastTargetDateRef.current,
      events,
      writableCalendarIds,
      timeZone,
    });
    if (reminderCmd) {
      if (reminderCmd.kind === 'disambiguate') {
        lastCandidatesRef.current = reminderCmd.candidates;
        lastIntentRef.current = reminderCmd.intent;
        lastTargetDateRef.current = reminderCmd.targetDate || null;
        const assistantTurn: ChatTurn = {
          id: makeId('ast'),
          role: 'assistant',
          text: reminderCmd.reply,
          timestamp: new Date(),
        };
        setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
        setInputText('');
        setLocalStatus('Tria quina activitat vols modificar.');
        return;
      }

      // Netegem la desambiguació anterior un cop resolta una ordre
      lastCandidatesRef.current = [];
      lastIntentRef.current = null;
      lastTargetDateRef.current = null;

      if (reminderCmd.kind === 'action') {
        const act = reminderCmd.action;

        // Els recordatoris locals d'eliminar i marcar com a fet s'apliquen a l'instant (amb opció «Desfés»)
        if (act.action === 'delete') {
          onDeleteReminder(act.reminderId);
          if (lastReminderIdRef.current === act.reminderId) {
            lastReminderIdRef.current = null;
          }
          const assistantTurn: ChatTurn = {
            id: makeId('ast'),
            role: 'assistant',
            text: reminderCmd.reply,
            timestamp: new Date(),
            pendingReminderActions: [{ ...act, saved: true }],
          };
          setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
          setInputText('');
          setLocalStatus(`Eliminat «${act.originalText}».`);
          return;
        }

        if (act.action === 'complete') {
          onUpdateReminder(act.reminderId, { completed: true });
          lastReminderIdRef.current = act.reminderId;
          const assistantTurn: ChatTurn = {
            id: makeId('ast'),
            role: 'assistant',
            text: reminderCmd.reply,
            timestamp: new Date(),
            pendingReminderActions: [{ ...act, saved: true }],
          };
          setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
          setInputText('');
          setLocalStatus(`Marcat «${act.originalText}» com a fet.`);
          return;
        }

        // Edició de títol o data: mostrem targeta editable per confirmar
        lastReminderIdRef.current = act.reminderId;
        const assistantTurn: ChatTurn = {
          id: makeId('ast'),
          role: 'assistant',
          text: reminderCmd.reply,
          timestamp: new Date(),
          pendingReminderActions: [act],
        };
        setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
        setInputText('');
        setLocalStatus('Revisa i confirma el canvi al recordatori.');
        return;
      }

      if (reminderCmd.kind === 'event_action') {
        lastEventIdRef.current = reminderCmd.eventAction.eventId;
        const assistantTurn: ChatTurn = {
          id: makeId('ast'),
          role: 'assistant',
          text: reminderCmd.reply,
          timestamp: new Date(),
          pendingEventActions: [reminderCmd.eventAction],
        };
        setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
        setInputText('');
        setLocalStatus(
          reminderCmd.eventAction.action === 'reschedule'
            ? 'Confirma per canviar la data a Google Calendar.'
            : 'Confirma per eliminar-lo de Google Calendar.'
        );
        return;
      }

      // MAI no creem un recordatori nou quan l'ordre no ha trobat coincidència
      const assistantTurn: ChatTurn = {
        id: makeId('ast'),
        role: 'assistant',
        text: reminderCmd.reply,
        timestamp: new Date(),
      };
      setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
      setInputText('');
      setLocalStatus(null);
      return;
    }

    const parsed = parseCatalanPlannerInput(trimmed, new Date());

    const pendingEvents: ParsedEventDraft[] = parsed.events.map((ev) => ({
      id: makeId('evdraft'),
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      isAllDay: ev.isAllDay,
      location: ev.location,
      notes: ev.notes,
      targetCalendarId: defaultCalendarId,
      saved: false,
    }));

    const pendingTasks: ParsedTaskDraft[] = parsed.tasks.map((tk) => ({
      id: makeId('tkdraft'),
      text: tk.text,
      category: normalizeCategory(tk.category),
      dueDate: tk.dueDate,
      saved: false,
    }));

    const assistantTurn: ChatTurn = {
      id: makeId('ast'),
      role: 'assistant',
      text: parsed.reply,
      timestamp: new Date(),
      pendingEvents,
      pendingTasks,
    };

    setTurns((prev) => [...prev.slice(-6), userTurn, assistantTurn]);
    setInputText('');
    setLocalStatus(
      pendingEvents.length > 0 || pendingTasks.length > 0
        ? 'Revisa i confirma abans de desar.'
        : null
    );
  };

  const handleSubmitText = (e?: FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    processInput(inputText, false);
  };

  const startVoiceDictation = () => {
    if (isListening) return;
    setErrorMsg(null);

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setErrorMsg(
        'Aquest navegador no té dictat directe. Al teclat de l’iPhone prem la icona del micròfon dins del quadre de text per dictar gratis.'
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'ca-ES';
      recognition.interimResults = true;
      recognition.continuous = false;
      latestTranscriptRef.current = '';

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }
        const combined = `${finalText} ${interimText}`.trim();
        latestTranscriptRef.current = combined;
        setInputText(combined);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setLocalStatus(null);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setErrorMsg(
            "Permet el micròfon al navegador (o fes servir la icona de micròfon del teclat de l'iPhone)."
          );
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setErrorMsg("No s'ha pogut escoltar l'àudio. Torna-ho a provar o dicta amb el teclat.");
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const captured = latestTranscriptRef.current.trim();
        if (captured) {
          processInput(captured, true);
        } else {
          setLocalStatus(null);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      setLocalStatus('Escoltant en català… parla ara.');
      recognition.start();
    } catch {
      setIsListening(false);
      setErrorMsg(
        "No s'ha pogut obrir el micròfon del navegador. Pots usar el micròfon del teclat de l'iPhone."
      );
    }
  };

  const stopVoiceDictation = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      setIsListening(false);
    }
  };

  const handleConfirmEvent = async (turnId: string, draft: ParsedEventDraft) => {
    if (!draft.targetCalendarId) {
      setErrorMsg('No tens cap calendari editable disponible. Reconnecta amb Google.');
      return;
    }
    setSavingDraftId(draft.id);
    setErrorMsg(null);
    try {
      await onSaveEventToGoogle(draft);
      setTurns((prev) =>
        prev.map((turn) =>
          turn.id !== turnId
            ? turn
            : {
                ...turn,
                pendingEvents: turn.pendingEvents?.map((ev) =>
                  ev.id === draft.id ? { ...ev, saved: true } : ev
                ),
              }
        )
      );
      setLocalStatus(`Afegit «${draft.title}» a Google Calendar.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No s'ha pogut desar l'esdeveniment a Google Calendar."
      );
    } finally {
      setSavingDraftId(null);
    }
  };

  const handleUpdateEventDraft = (
    turnId: string,
    draftId: string,
    patch: Partial<ParsedEventDraft>
  ) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingEvents: turn.pendingEvents?.map((ev) =>
                ev.id === draftId ? { ...ev, ...patch } : ev
              ),
            }
      )
    );
  };

  const handleDiscardEvent = (turnId: string, draftId: string) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingEvents: turn.pendingEvents?.filter((ev) => ev.id !== draftId),
            }
      )
    );
  };

  const handleConfirmTask = (turnId: string, task: ParsedTaskDraft) => {
    onSaveTaskLocal(task);
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingTasks: turn.pendingTasks?.map((tk) =>
                tk.id === task.id ? { ...tk, saved: true } : tk
              ),
            }
      )
    );
    setLocalStatus(`Afegit «${task.text}» als recordatoris.`);
  };

  const handleDiscardTask = (turnId: string, taskId: string) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingTasks: turn.pendingTasks?.filter((tk) => tk.id !== taskId),
            }
      )
    );
  };

  const handleUpdateReminderActionDraft = (
    turnId: string,
    actionId: string,
    patch: Partial<PendingReminderAction>
  ) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingReminderActions: turn.pendingReminderActions?.map((act) =>
                act.id === actionId ? { ...act, ...patch } : act
              ),
            }
      )
    );
  };

  const handleConfirmReminderAction = (turnId: string, act: PendingReminderAction) => {
    if (act.action === 'delete') {
      onDeleteReminder(act.reminderId);
      if (lastReminderIdRef.current === act.reminderId) {
        lastReminderIdRef.current = null;
      }
      setLocalStatus(`Eliminat «${act.originalText}».`);
    } else if (act.action === 'complete') {
      onUpdateReminder(act.reminderId, { completed: true });
      lastReminderIdRef.current = act.reminderId;
      setLocalStatus(`Marcat «${act.originalText}» com a fet.`);
    } else {
      const nextText = act.newText.trim();
      if (!nextText) return;
      onUpdateReminder(act.reminderId, {
        text: nextText,
        dueDate: act.newDueDate || undefined,
      });
      lastReminderIdRef.current = act.reminderId;
      setLocalStatus(`Actualitzat «${nextText}».`);
    }

    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingReminderActions: turn.pendingReminderActions?.map((item) =>
                item.id === act.id ? { ...item, saved: true } : item
              ),
            }
      )
    );
  };

  const handleUndoReminderAction = (turnId: string, act: PendingReminderAction) => {
    if (act.action === 'delete' && act.deletedSnapshot) {
      onRestoreReminder(act.deletedSnapshot);
      lastReminderIdRef.current = act.deletedSnapshot.id;
      setLocalStatus(`Recuperat «${act.originalText}».`);
    } else if (act.action === 'complete') {
      onUpdateReminder(act.reminderId, { completed: act.previousCompleted ?? false });
      setLocalStatus(`«${act.originalText}» tornat a pendent.`);
    }

    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingReminderActions: turn.pendingReminderActions?.map((item) =>
                item.id === act.id ? { ...item, undone: true } : item
              ),
            }
      )
    );
  };

  const handleConfirmEventAction = async (turnId: string, evAct: PendingCalendarEventAction) => {
    const targetEvent = events.find((ev) => ev.id === evAct.eventId);
    if (!targetEvent) {
      setErrorMsg('Aquest esdeveniment ja no és a la llista.');
      return;
    }
    setSavingDraftId(evAct.id);
    setErrorMsg(null);
    try {
      if (evAct.action === 'reschedule' && evAct.newDate) {
        await onRescheduleEventInGoogle(targetEvent, evAct.newDate);
        setLocalStatus(`Mogut «${evAct.title}» al ${evAct.newDate} a Google Calendar.`);
      } else {
        await onDeleteEventFromGoogle(targetEvent);
        if (lastEventIdRef.current === evAct.eventId) {
          lastEventIdRef.current = null;
        }
        setLocalStatus(`Eliminat «${evAct.title}» de Google Calendar.`);
      }
      setTurns((prev) =>
        prev.map((turn) =>
          turn.id !== turnId
            ? turn
            : {
                ...turn,
                pendingEventActions: turn.pendingEventActions?.map((item) =>
                  item.id === evAct.id ? { ...item, saved: true } : item
                ),
              }
        )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : evAct.action === 'reschedule'
            ? "No s'ha pogut moure l'esdeveniment a Google Calendar."
            : "No s'ha pogut eliminar l'esdeveniment de Google Calendar."
      );
    } finally {
      setSavingDraftId(null);
    }
  };

  const handleDiscardEventAction = (turnId: string, actionId: string) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingEventActions: turn.pendingEventActions?.filter(
                (item) => item.id !== actionId
              ),
            }
      )
    );
  };

  const handleDiscardReminderAction = (turnId: string, actionId: string) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id !== turnId
          ? turn
          : {
              ...turn,
              pendingReminderActions: turn.pendingReminderActions?.filter(
                (item) => item.id !== actionId
              ),
            }
      )
    );
  };

  const startInlineEdit = (rem: ReminderItem) => {
    setEditingReminderId(rem.id);
    setEditText(rem.text);
    setEditDueDate(rem.dueDate || '');
    setEditScope(inferReminderScope(rem));
  };

  const cancelInlineEdit = () => {
    setEditingReminderId(null);
    setEditText('');
    setEditDueDate('');
  };

  const saveInlineEdit = (id: string) => {
    const cleanText = editText.trim();
    if (!cleanText) return;
    onUpdateReminder(id, {
      text: cleanText,
      dueDate: editDueDate || undefined,
      scope: editScope,
      category: editScope === 'uni' ? 'deure' : 'recordatori',
    });
    setLocalStatus(`Recordatori «${cleanText}» actualitzat.`);
    cancelInlineEdit();
  };

  const handleInlineDelete = (rem: ReminderItem) => {
    onDeleteReminder(rem.id);
    if (editingReminderId === rem.id) {
      cancelInlineEdit();
    }
    setLocalStatus(`Eliminat «${rem.text}».`);
  };

  const statusDisplay = localStatus || lastStatusText;

  return (
    <section
      aria-label="El meu planificador"
      className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#1F242B] dark:text-slate-50">
          El meu planificador
        </h1>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-upf-700 dark:hover:text-upf-400 cursor-pointer"
          >
            Neteja xat
          </button>
        )}
      </div>

      <form onSubmit={handleSubmitText} className="space-y-3">
        <textarea
          rows={2}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              handleSubmitText();
            }
          }}
          placeholder="Ex.: «Demà examen d’Història a les 10» · «Mou PAC 2 a divendres» · «Elimina comprar llibreta»"
          className="w-full min-h-[72px] p-3.5 rounded-lg border border-[#D1D5DB] dark:border-[#323844] bg-[#FAFAFB] dark:bg-[#121519] text-sm text-[#1F242B] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-y focus:outline-none focus:ring-2 focus:ring-upf-600 focus:border-upf-600"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={!inputText.trim() || isListening}
            className="min-h-[40px] px-4 rounded-lg bg-upf-600 hover:bg-upf-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Envia</span>
          </button>

          {!isListening ? (
            <button
              type="button"
              onClick={startVoiceDictation}
              aria-label="Dicta amb micròfon"
              className="min-h-[40px] px-3.5 rounded-lg border border-upf-200 dark:border-upf-900/70 bg-upf-50 dark:bg-upf-950/35 text-upf-700 dark:text-upf-300 hover:bg-upf-100 dark:hover:bg-upf-950/60 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>Dicta</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopVoiceDictation}
              className="min-h-[40px] px-3.5 rounded-lg bg-upf-700 hover:bg-upf-800 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Atura</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowManageReminders((prev) => !prev)}
            className={`min-h-[40px] px-3.5 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              showManageReminders
                ? 'border-upf-600 bg-upf-50 text-upf-700 dark:border-upf-500 dark:bg-upf-950/40 dark:text-upf-300'
                : 'border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#1F242B] dark:text-slate-200'
            }`}
          >
            <ListChecks className="w-4 h-4" />
            <span className="tabular-nums">Edita recordatoris ({reminders.length})</span>
          </button>

          <button
            type="button"
            onClick={onRefreshGoogle}
            disabled={isRefreshing}
            className="min-h-[40px] px-3.5 rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#1F242B] dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Actualitza Google</span>
          </button>
        </div>
      </form>

      {/* Gestió directa i ràpida dels recordatoris existents des d'aquest apartat */}
      {showManageReminders && (
        <div className="rounded-lg border border-[#DDE1E6] dark:border-[#2A2F38] bg-[#FAFAFB] dark:bg-[#121519] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[#DDE1E6] dark:border-[#2A2F38] flex items-center justify-between gap-2 bg-[#F2F3F5] dark:bg-[#171A1F]">
            <h2 className="text-xs font-semibold text-[#1F242B] dark:text-slate-200">
              Recordatoris existents
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowManageReminders(false);
                cancelInlineEdit();
              }}
              aria-label="Tanca la gestió de recordatoris"
              className="text-slate-500 hover:text-[#1F242B] dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sortedReminders.length === 0 ? (
            <p className="px-4 py-5 text-xs text-slate-500 dark:text-slate-400 text-center">
              Encara no tens cap recordatori guardat.
            </p>
          ) : (
            <ul className="divide-y divide-[#DDE1E6] dark:divide-[#2A2F38] max-h-72 overflow-y-auto subtle-scroll">
              {sortedReminders.map((rem) => {
                const isEditing = editingReminderId === rem.id;
                const scopeLabel = inferReminderScope(rem) === 'uni' ? 'Universitat' : 'Personal';

                return (
                  <li key={rem.id} className="px-3.5 py-2.5">
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          aria-label="Nou títol del recordatori"
                          className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-white dark:bg-[#171A1F] text-sm text-[#1F242B] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-upf-600"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => setEditDueDate(e.target.value)}
                            aria-label="Nova data del recordatori"
                            className="min-h-[36px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-white dark:bg-[#171A1F] text-xs tabular-nums text-[#1F242B] dark:text-slate-200"
                          />
                          {editDueDate && (
                            <button
                              type="button"
                              onClick={() => setEditDueDate('')}
                              className="min-h-[36px] px-2 rounded-lg text-xs text-slate-500 hover:text-upf-700 dark:hover:text-upf-400 cursor-pointer"
                            >
                              Treu data
                            </button>
                          )}
                          <select
                            value={editScope}
                            onChange={(e) => setEditScope(e.target.value as TodoScope)}
                            aria-label="Secció del recordatori"
                            className="min-h-[36px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-white dark:bg-[#171A1F] text-xs text-[#1F242B] dark:text-slate-200"
                          >
                            <option value="uni">Universitat</option>
                            <option value="personal">Personal</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!editText.trim()}
                            onClick={() => saveInlineEdit(rem.id)}
                            className="min-h-[34px] px-3 rounded-lg bg-upf-600 hover:bg-upf-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Desa</span>
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineEdit}
                            className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel·la
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm break-words ${
                              rem.completed
                                ? 'text-slate-400 dark:text-slate-500 line-through'
                                : 'text-[#1F242B] dark:text-slate-100'
                            }`}
                          >
                            {rem.text}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {scopeLabel}
                            {rem.dueDate ? ` · ${rem.dueDate}` : ' · Sense data'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startInlineEdit(rem)}
                            aria-label={`Edita «${rem.text}»`}
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-upf-700 dark:hover:text-upf-400 hover:bg-upf-50 dark:hover:bg-upf-950/35 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInlineDelete(rem)}
                            aria-label={`Elimina «${rem.text}»`}
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/35 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {needsWriteReauth && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span>Per afegir esdeveniments nous a Google Calendar, reconecta i accepta el permís d&apos;escriptura.</span>
          <button
            type="button"
            onClick={onReconnectGoogle}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Reconnecta
          </button>
        </div>
      )}

      {errorMsg && (
        <p
          role="alert"
          className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2"
        >
          {errorMsg}
        </p>
      )}

      {statusDisplay && !errorMsg && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{statusDisplay}</p>
      )}

      {turns.length > 0 && (
        <div className="pt-3 border-t border-[#DDE1E6] dark:border-[#2A2F38] space-y-3 max-h-[380px] overflow-y-auto subtle-scroll">
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              {turn.role === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-xl rounded-br-sm bg-upf-50 dark:bg-upf-950/40 border border-upf-200 dark:border-upf-900/60 px-3.5 py-2 text-sm text-[#1F242B] dark:text-slate-100">
                    <p>{turn.text}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {turn.isVoice ? 'Veu · ' : ''}
                      {formatTime(turn.timestamp, timeZone)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="max-w-[95%] rounded-xl rounded-bl-sm bg-[#F2F3F5] dark:bg-[#121519] border border-[#DDE1E6] dark:border-[#2A2F38] px-3.5 py-2.5 text-sm text-[#1F242B] dark:text-slate-200">
                    {turn.text}
                  </div>

                  {/* Confirmació d'edició o eliminació de recordatoris existents */}
                  {turn.pendingReminderActions?.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-upf-700 dark:text-upf-400">
                          {act.action === 'delete' ? (
                            <Trash2 className="w-3.5 h-3.5" />
                          ) : act.action === 'complete' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Pencil className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {act.saved
                              ? act.action === 'delete'
                                ? 'Recordatori eliminat'
                                : act.action === 'complete'
                                ? 'Marcat com a fet'
                                : 'Recordatori actualitzat'
                              : act.action === 'delete'
                              ? 'Elimina recordatori'
                              : act.action === 'complete'
                              ? 'Marca com a fet'
                              : 'Edita recordatori'}
                          </span>
                        </span>
                        {!act.saved && (
                          <button
                            type="button"
                            onClick={() => handleDiscardReminderAction(turn.id, act.id)}
                            aria-label="Cancel·la acció"
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {act.action === 'delete' || act.action === 'complete' ? (
                        <div className="text-sm text-[#1F242B] dark:text-slate-100">
                          <p className="font-medium">{act.originalText}</p>
                          {act.originalDueDate && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              Data: {act.originalDueDate}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={act.newText}
                            disabled={act.saved}
                            onChange={(e) =>
                              handleUpdateReminderActionDraft(turn.id, act.id, {
                                newText: e.target.value,
                              })
                            }
                            aria-label="Títol actualitzat"
                            className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-sm font-medium text-[#1F242B] dark:text-slate-100 disabled:opacity-70"
                          />
                          <div className="flex items-center gap-2 sm:col-span-2">
                            <input
                              type="date"
                              value={act.newDueDate}
                              disabled={act.saved}
                              onChange={(e) =>
                                handleUpdateReminderActionDraft(turn.id, act.id, {
                                  newDueDate: e.target.value,
                                })
                              }
                              aria-label="Nova data"
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-xs tabular-nums text-[#1F242B] dark:text-slate-200 disabled:opacity-70"
                            />
                            {act.newDueDate && !act.saved && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateReminderActionDraft(turn.id, act.id, {
                                    newDueDate: '',
                                  })
                                }
                                className="text-xs text-slate-500 hover:text-upf-700 dark:hover:text-upf-400 cursor-pointer"
                              >
                                Treu data
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {act.saved ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {act.undone
                                ? 'Desfet'
                                : act.action === 'delete'
                                ? 'Eliminat'
                                : act.action === 'complete'
                                ? 'Marcat com a fet'
                                : 'Aplicat'}
                            </span>
                          </div>
                          {!act.undone && (act.action === 'delete' || act.action === 'complete') && (
                            <button
                              type="button"
                              onClick={() => handleUndoReminderAction(turn.id, act)}
                              className="text-xs font-medium text-upf-600 dark:text-upf-400 hover:underline cursor-pointer"
                            >
                              Desfés
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={act.action === 'edit' && !act.newText.trim()}
                            onClick={() => handleConfirmReminderAction(turn.id, act)}
                            className={`min-h-[36px] px-3.5 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                              act.action === 'delete'
                                ? 'bg-red-700 hover:bg-red-800'
                                : act.action === 'complete'
                                ? 'bg-emerald-700 hover:bg-emerald-800'
                                : 'bg-upf-600 hover:bg-upf-700'
                            }`}
                          >
                            {act.action === 'delete' ? (
                              <Trash2 className="w-3.5 h-3.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {act.action === 'delete'
                                ? 'Confirma eliminació'
                                : act.action === 'complete'
                                ? 'Marca com a fet'
                                : 'Confirma canvi'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscardReminderAction(turn.id, act.id)}
                            className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel·la
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Confirmació per eliminar o moure un esdeveniment de Google Calendar */}
                  {turn.pendingEventActions?.map((evAct) => {
                    const isReschedule = evAct.action === 'reschedule';
                    return (
                      <div
                        key={evAct.id}
                        className="rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-upf-700 dark:text-upf-400">
                            {isReschedule ? (
                              <CalendarPlus className="w-3.5 h-3.5" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {evAct.saved
                                ? isReschedule
                                  ? 'Data actualitzada a Google Calendar'
                                  : 'Eliminat de Google Calendar'
                                : isReschedule
                                  ? 'Canvia de dia a Google Calendar'
                                  : 'Elimina de Google Calendar'}
                            </span>
                          </span>
                          {!evAct.saved && (
                            <button
                              type="button"
                              onClick={() => handleDiscardEventAction(turn.id, evAct.id)}
                              aria-label="Cancel·la acció"
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="text-sm text-[#1F242B] dark:text-slate-100">
                          <p className="font-medium">{evAct.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {isReschedule && evAct.newDate
                              ? `${evAct.dateLabel} → ${evAct.newDate}`
                              : evAct.dateLabel}{' '}
                            · {evAct.calendarName}
                          </p>
                        </div>

                        {evAct.saved ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            <span>{isReschedule ? 'Mogut' : 'Eliminat'}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingDraftId === evAct.id}
                              onClick={() => void handleConfirmEventAction(turn.id, evAct)}
                              className={`min-h-[36px] px-3.5 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                isReschedule
                                  ? 'bg-upf-600 hover:bg-upf-700'
                                  : 'bg-red-700 hover:bg-red-800'
                              }`}
                            >
                              {isReschedule ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {savingDraftId === evAct.id
                                  ? isReschedule
                                    ? 'Movent…'
                                    : 'Eliminant…'
                                  : isReschedule
                                    ? 'Confirma canvi de data'
                                    : 'Confirma eliminació'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDiscardEventAction(turn.id, evAct.id)}
                              className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Cancel·la
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {turn.pendingEvents?.map((draft) => (
                    <div
                      key={draft.id}
                      className="rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-upf-700 dark:text-upf-400">
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>
                            {draft.saved ? 'Desat a Google Calendar' : 'Nou esdeveniment per confirmar'}
                          </span>
                        </div>
                        {!draft.saved && (
                          <button
                            type="button"
                            onClick={() => handleDiscardEvent(turn.id, draft.id)}
                            aria-label="Descarta esdeveniment"
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                        <input
                          type="text"
                          value={draft.title}
                          disabled={draft.saved}
                          onChange={(e) =>
                            handleUpdateEventDraft(turn.id, draft.id, { title: e.target.value })
                          }
                          aria-label="Títol de l'esdeveniment"
                          className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-[#1F242B] dark:text-slate-100 font-medium text-sm disabled:opacity-70"
                        />
                        <input
                          type="date"
                          value={draft.date}
                          disabled={draft.saved}
                          onChange={(e) =>
                            handleUpdateEventDraft(turn.id, draft.id, { date: e.target.value })
                          }
                          aria-label="Data"
                          className="min-h-[38px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-[#1F242B] dark:text-slate-200 text-xs tabular-nums disabled:opacity-70"
                        />
                        {!draft.isAllDay && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={draft.startTime}
                              disabled={draft.saved}
                              onChange={(e) =>
                                handleUpdateEventDraft(turn.id, draft.id, {
                                  startTime: e.target.value,
                                })
                              }
                              aria-label="Hora d'inici"
                              className="flex-1 min-h-[38px] px-2 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-xs tabular-nums text-[#1F242B] dark:text-slate-200 disabled:opacity-70"
                            />
                            <span className="text-slate-400 text-xs">–</span>
                            <input
                              type="time"
                              value={draft.endTime}
                              disabled={draft.saved}
                              onChange={(e) =>
                                handleUpdateEventDraft(turn.id, draft.id, {
                                  endTime: e.target.value,
                                })
                              }
                              aria-label="Hora de finalització"
                              className="flex-1 min-h-[38px] px-2 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-xs tabular-nums text-[#1F242B] dark:text-slate-200 disabled:opacity-70"
                            />
                          </div>
                        )}
                      </div>

                      {writableCalendars.length > 0 && !draft.saved && (
                        <select
                          value={draft.targetCalendarId}
                          onChange={(e) =>
                            handleUpdateEventDraft(turn.id, draft.id, {
                              targetCalendarId: e.target.value,
                            })
                          }
                          aria-label="Calendari de destinació"
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D1D5DB] dark:border-[#3A414E] bg-[#FAFAFB] dark:bg-[#171A1F] text-xs text-slate-700 dark:text-slate-300"
                        >
                          {writableCalendars.map((c) => (
                            <option key={c.id} value={c.id}>
                              Calendari: {c.summary}
                            </option>
                          ))}
                        </select>
                      )}

                      {draft.saved ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          <span>Afegit al calendari</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={savingDraftId === draft.id || !draft.title.trim() || !draft.date}
                            onClick={() => handleConfirmEvent(turn.id, draft)}
                            className="min-h-[38px] px-3.5 rounded-lg bg-upf-600 hover:bg-upf-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{savingDraftId === draft.id ? 'Desant…' : 'Confirma i desa'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscardEvent(turn.id, draft.id)}
                            className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel·la
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {turn.pendingTasks?.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-lg border border-[#DDE1E6] dark:border-[#323844] bg-white dark:bg-[#121519] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#1F242B] dark:text-slate-100 truncate">
                          {task.text}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {task.category}
                          {task.dueDate ? ` · ${task.dueDate}` : ''}
                        </p>
                      </div>
                      {task.saved ? (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Afegit
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmTask(turn.id, task)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#1F242B] dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
                          >
                            {task.category === 'recordatori' ? 'Afegeix recordatori' : 'Afegeix a deures'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscardTask(turn.id, task.id)}
                            aria-label="Descarta deure"
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
