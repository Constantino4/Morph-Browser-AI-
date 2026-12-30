import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudJobItem, ScheduledTaskItem, ScheduledTaskMode } from '../types/agent';

interface CloudJobsModalProps {
  isOpen: boolean;
  jobs: CloudJobItem[];
  scheduledTasks: ScheduledTaskItem[];
  initialTab?: 'alerts' | 'schedule';
  draftSchedule?: { title: string; objective: string } | null;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  onMarkRead: (jobId: string) => void;
  onCreateScheduledTask: (payload: {
    title: string;
    objective: string;
    mode: ScheduledTaskMode;
    runAtMs: number;
    intervalMinutes: number;
    saveToVault: boolean;
  }) => Promise<void>;
  onTogglePauseScheduledTask: (task: ScheduledTaskItem) => Promise<void>;
  onRunScheduledTaskNow: (taskId: string) => Promise<void>;
  onDeleteScheduledTask: (taskId: string) => Promise<void>;
  onOpenVaultNote?: (noteId?: string) => void;
  onClose: () => void;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatCountdown(targetMs: number): string {
  const diff = targetMs - Date.now();
  if (diff <= 0) return 'Pronta a executar';
  const totalMin = Math.floor(diff / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `Em ${days}d ${hours}h`;
  if (hours > 0) return `Em ${hours}h ${mins}m`;
  return `Em ${Math.max(1, mins)}m`;
}

export const CloudJobsModal: React.FC<CloudJobsModalProps> = ({
  isOpen,
  jobs,
  scheduledTasks,
  initialTab = 'alerts',
  draftSchedule,
  notificationPermission,
  onRequestNotifications,
  onMarkRead,
  onCreateScheduledTask,
  onTogglePauseScheduledTask,
  onRunScheduledTaskNow,
  onDeleteScheduledTask,
  onOpenVaultNote,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'alerts' | 'schedule'>(initialTab);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [mode, setMode] = useState<ScheduledTaskMode>('once');
  const [delayDaysPreset, setDelayDaysPreset] = useState<number>(10);
  const [customDateTime, setCustomDateTime] = useState<string>(() =>
    toDatetimeLocalValue(Date.now() + 10 * 24 * 3600_000)
  );
  const [intervalMinutes, setIntervalMinutes] = useState<number>(1440);
  const [saveToVault, setSaveToVault] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    if (draftSchedule) {
      setActiveTab('schedule');
      setTitle(draftSchedule.title);
      setObjective(draftSchedule.objective);
    }
  }, [isOpen, initialTab, draftSchedule]);

  if (!isOpen) return null;

  const unreadCount = jobs.filter((j) => !j.alertRead && j.status !== 'running').length;
  const activeScheduledCount = scheduledTasks.filter(
    (t) => t.status === 'scheduled' || t.status === 'running'
  ).length;

  const applyDayPreset = (days: number) => {
    setDelayDaysPreset(days);
    setCustomDateTime(toDatetimeLocalValue(Date.now() + days * 24 * 3600_000));
  };

  const handleSubmitSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanObjective = objective.trim() || title.trim();
    const cleanTitle = title.trim() || cleanObjective.slice(0, 72);
    if (!cleanObjective) {
      setFormError('Indica o título e o que o servidor deve executar.');
      return;
    }

    let runAtMs = Date.now() + Math.max(1, delayDaysPreset) * 24 * 3600_000;
    if (mode === 'once') {
      const parsed = new Date(customDateTime).getTime();
      if (!Number.isNaN(parsed) && parsed > Date.now() - 60_000) {
        runAtMs = parsed;
      }
    } else {
      runAtMs = Date.now() + Math.max(5, intervalMinutes) * 60_000;
    }

    setIsCreating(true);
    try {
      await onCreateScheduledTask({
        title: cleanTitle,
        objective: cleanObjective,
        mode,
        runAtMs,
        intervalMinutes: mode === 'recurring' ? Math.max(5, intervalMinutes) : 0,
        saveToVault,
      });
      setTitle('');
      setObjective('');
    } catch (err: any) {
      setFormError(err?.message || 'Não foi possível agendar a tarefa.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRunNow = async (taskId: string) => {
    setRunningTaskId(taskId);
    try {
      await onRunScheduledTaskNow(taskId);
    } finally {
      setRunningTaskId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#18181b] border border-slate-200 dark:border-[#2f2f35] rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-[#ececec] flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2a2a30] flex items-center justify-between gap-3 bg-slate-50 dark:bg-[#1e1e22] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                Fila Persistente & Alertas do Servidor
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                Executa mesmo offline e envia alertas no sininho
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#2a2a30] cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#26262c] bg-slate-50/60 dark:bg-[#141417] shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#222229]">
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                activeTab === 'alerts'
                  ? 'bg-white dark:bg-[#2f2f38] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BellRing className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                Alertas & Execuções{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                activeTab === 'schedule'
                  ? 'bg-white dark:bg-[#2f2f38] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                Agendar Longo Prazo ({activeScheduledCount})
              </span>
            </button>
          </div>
        </div>

        {activeTab === 'alerts' ? (
          <>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#26262c] bg-slate-50/40 dark:bg-[#141417] flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600 dark:text-neutral-300 leading-snug">
                {notificationPermission === 'granted' ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Alertas do sistema ativos no dispositivo
                  </span>
                ) : notificationPermission === 'denied' ? (
                  <span className="text-amber-600 dark:text-amber-300">
                    Notificações bloqueadas nas definições do navegador
                  </span>
                ) : notificationPermission === 'unsupported' ? (
                  <span className="text-slate-500 dark:text-neutral-400">
                    Alertas exibidos diretamente no sininho do aplicativo
                  </span>
                ) : (
                  <span>Ativa notificações para receber alertas ao sair do app</span>
                )}
              </div>

              {notificationPermission === 'default' && (
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium shrink-0 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Ativar Alertas</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {jobs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-neutral-500">
                  Nenhuma execução registada ainda. Envia um pedido ao chat ou agenda uma tarefa de longo prazo.
                </div>
              ) : (
                jobs.map((job) => (
                  <div
                    key={job.id}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      job.alertRead
                        ? 'bg-slate-50 dark:bg-[#1c1c20] border-slate-200 dark:border-[#292930]'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        {job.status === 'running' ? (
                          <Loader2 className="w-4 h-4 text-sky-500 animate-spin shrink-0 mt-0.5" />
                        ) : job.status === 'failed' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                            {job.objective}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5 tabular-nums">
                            {new Date(job.finishedAt || job.startedAt).toLocaleString('pt-PT')}
                          </div>
                        </div>
                      </div>

                      {!job.alertRead && job.status !== 'running' && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(job.id)}
                          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#27272e] hover:bg-slate-300 dark:hover:bg-[#32323a] text-[11px] text-emerald-700 dark:text-emerald-300 font-medium shrink-0 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Lido</span>
                        </button>
                      )}
                    </div>

                    {job.summary && (
                      <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed line-clamp-3">
                        {job.summary.replace(/[#*`]/g, '')}
                      </p>
                    )}

                    {job.objective.startsWith('[Agendada]') && onOpenVaultNote && (
                      <button
                        type="button"
                        onClick={() => onOpenVaultNote()}
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Ver relatório em Notas e Tarefas</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Schedule New Long-Term Task Form */}
            <form
              onSubmit={(e) => void handleSubmitSchedule(e)}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2c2c34] bg-slate-50 dark:bg-[#141418] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Nova Tarefa Agendada no Servidor
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#222229]">
                  <button
                    type="button"
                    onClick={() => setMode('once')}
                    className={`min-h-[28px] px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      mode === 'once'
                        ? 'bg-white dark:bg-[#2f2f38] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-neutral-400'
                    }`}
                  >
                    Data Futura
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('recurring')}
                    className={`min-h-[28px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      mode === 'recurring'
                        ? 'bg-white dark:bg-[#2f2f38] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-neutral-400'
                    }`}
                  >
                    <Repeat className="w-3 h-3" />
                    <span>Recorrente</span>
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título (ex: Comparar preços de portátil em 10 dias)"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1c1c21] border border-slate-200 dark:border-[#30303a] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
              />

              <textarea
                rows={2}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Instrução completa para o agente executar no servidor mesmo que estejas offline..."
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1c1c21] border border-slate-200 dark:border-[#30303a] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-blue-500 resize-none"
              />

              {mode === 'once' ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[1, 3, 10, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => applyDayPreset(d)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer tabular-nums ${
                          delayDaysPreset === d
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-[#222229] border border-slate-200 dark:border-[#30303a] text-slate-700 dark:text-neutral-300'
                        }`}
                      >
                        +{d} {d === 1 ? 'dia' : 'dias'}
                      </button>
                    ))}
                  </div>
                  <input
                    type="datetime-local"
                    value={customDateTime}
                    onChange={(e) => {
                      setDelayDaysPreset(0);
                      setCustomDateTime(e.target.value);
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1c1c21] border border-slate-200 dark:border-[#30303a] text-xs text-slate-800 dark:text-neutral-200 tabular-nums"
                  />
                </div>
              ) : (
                <select
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                  className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1c1c21] border border-slate-200 dark:border-[#30303a] text-xs text-slate-800 dark:text-neutral-200"
                >
                  <option value={360}>A cada 6 horas</option>
                  <option value={1440}>Todos os dias (24h)</option>
                  <option value={4320}>A cada 3 dias</option>
                  <option value={10080}>Todas as semanas (7 dias)</option>
                  <option value={14400}>A cada 10 dias</option>
                </select>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToVault}
                    onChange={(e) => setSaveToVault(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  <span>Guardar relatório em Notas e Tarefas</span>
                </label>

                <button
                  type="submit"
                  disabled={isCreating}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {isCreating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Agendar no Servidor</span>
                </button>
              </div>

              {formError && (
                <p className="text-xs text-rose-500 font-medium">{formError}</p>
              )}
            </form>

            {/* Scheduled Queue List */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                Tarefas Agendadas ({scheduledTasks.length})
              </div>
              {scheduledTasks.length === 0 ? (
                <p className="text-xs text-center text-slate-500 dark:text-neutral-500 py-6">
                  Ainda não tens tarefas de longo prazo agendadas. Podes criar acima ou pedir no chat (ex.: &quot;agenda para daqui a 10 dias...&quot;).
                </p>
              ) : (
                scheduledTasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2b2b33] bg-white dark:bg-[#1c1c21] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {task.title}
                        </div>
                        <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                          <span>
                            {task.status === 'completed'
                              ? 'Concluída'
                              : task.status === 'running'
                                ? 'A executar no servidor'
                                : task.status === 'paused'
                                  ? 'Pausada'
                                  : task.status === 'failed'
                                    ? 'Falhou'
                                    : formatCountdown(task.runAtMs)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(task.runAtMs).toLocaleString('pt-PT')}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {task.mode === 'recurring'
                              ? `Recorrente (${Math.round(task.intervalMinutes / 60)}h)`
                              : 'Única'}
                          </span>
                          {task.runCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{task.runCount} exec.</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-neutral-300 line-clamp-2">
                      {task.objective}
                    </p>

                    {task.lastSummary && (
                      <p className="text-[11.5px] text-emerald-700 dark:text-emerald-300 line-clamp-2">
                        Último resultado: {task.lastSummary.replace(/[#*`]/g, '')}
                      </p>
                    )}

                    <div className="flex items-center flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={runningTaskId === task.id || task.status === 'running'}
                        onClick={() => void handleRunNow(task.id)}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {runningTaskId === task.id || task.status === 'running' ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        <span>Executar Agora</span>
                      </button>

                      {(task.mode === 'recurring' || task.status === 'scheduled' || task.status === 'paused') &&
                        task.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => void onTogglePauseScheduledTask(task)}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#272730] text-slate-700 dark:text-neutral-200 text-[11px] font-medium cursor-pointer"
                          >
                            {task.status === 'paused' ? (
                              <>
                                <Play className="w-3 h-3" />
                                <span>Retomar</span>
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3" />
                                <span>Pausar</span>
                              </>
                            )}
                          </button>
                        )}

                      {task.resultNoteId && onOpenVaultNote && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenVaultNote(task.resultNoteId);
                            onClose();
                          }}
                          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Abrir Relatório</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void onDeleteScheduledTask(task.id)}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-medium cursor-pointer ml-auto"
                        aria-label="Eliminar tarefa agendada"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
