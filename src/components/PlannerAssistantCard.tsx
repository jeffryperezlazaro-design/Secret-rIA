import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Mic,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import {
  CalendarItem,
  ChatTurn,
  ParsedEventDraft,
  ParsedTaskDraft,
  ReminderCategory,
} from '../types/calendar';
import { parseCatalanPlannerInput } from '../utils/catalanEventParser';
import { formatTime } from '../utils/dateUtils';

interface PlannerAssistantCardProps {
  writableCalendars: CalendarItem[];
  onRefreshGoogle: () => void;
  isRefreshing: boolean;
  lastStatusText: string;
  onSaveEventToGoogle: (draft: ParsedEventDraft) => Promise<void>;
  onSaveTaskLocal: (draft: ParsedTaskDraft) => void;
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
  onRefreshGoogle,
  isRefreshing,
  lastStatusText,
  onSaveEventToGoogle,
  onSaveTaskLocal,
  timeZone,
  needsWriteReauth,
  onReconnectGoogle,
}: PlannerAssistantCardProps) {
  const [inputText, setInputText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);

  // Reconeixement de veu natiu del navegador (gratuït, compatible amb Safari iOS i Chrome)
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestTranscriptRef = useRef('');

  const defaultCalendarId =
    writableCalendars.find((c) => c.primary)?.id || writableCalendars[0]?.id || '';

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

    const parsed = parseCatalanPlannerInput(trimmed, new Date());

    const userTurn: ChatTurn = {
      id: makeId('usr'),
      role: 'user',
      text: trimmed,
      timestamp: new Date(),
      isVoice,
    };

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
    setLocalStatus(`Afegit «${task.text}» a Deures pendents.`);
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

  const statusDisplay = localStatus || lastStatusText;

  return (
    <section
      aria-label="El meu planificador"
      className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          El meu planificador
        </h1>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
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
          placeholder="Ex.: «D’aquí 2 dies sessió de 3 a 4 de la tarda» o enganxa tasques del campus virtual"
          className="w-full min-h-[72px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-y focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={!inputText.trim() || isListening}
            className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Afegeix</span>
          </button>

          {!isListening ? (
            <button
              type="button"
              onClick={startVoiceDictation}
              aria-label="Dicta amb micròfon"
              className="min-h-[40px] px-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>Dicta</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopVoiceDictation}
              className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Atura</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshGoogle}
            disabled={isRefreshing}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Actualitza Google</span>
          </button>
        </div>
      </form>

      {needsWriteReauth && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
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
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 max-h-[380px] overflow-y-auto subtle-scroll">
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              {turn.role === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100">
                    <p>{turn.text}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {turn.isVoice ? 'Veu · ' : ''}
                      {formatTime(turn.timestamp, timeZone)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="max-w-[95%] rounded-2xl rounded-bl-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200">
                    {turn.text}
                  </div>

                  {turn.pendingEvents?.map((draft) => (
                    <div
                      key={draft.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">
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
                          className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium text-sm disabled:opacity-70"
                        />
                        <input
                          type="date"
                          value={draft.date}
                          disabled={draft.saved}
                          onChange={(e) =>
                            handleUpdateEventDraft(turn.id, draft.id, { date: e.target.value })
                          }
                          aria-label="Data"
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs tabular-nums disabled:opacity-70"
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
                              className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs tabular-nums text-slate-800 dark:text-slate-200 disabled:opacity-70"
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
                              className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs tabular-nums text-slate-800 dark:text-slate-200 disabled:opacity-70"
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
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300"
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
                            className="min-h-[38px] px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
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
                            className="min-h-[34px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
                          >
                            Afegeix a deures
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
