import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Globe,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CloudJobItem,
  ScheduledTaskItem,
  VaultTaskItem,
  VaultTaskPriority,
} from '../../types/agent';
import { formatRelativeDatePt } from '../../utils/ecosystemHelpers';

interface EcosystemTasksViewProps {
  vaultTasks: VaultTaskItem[];
  cloudJobs: CloudJobItem[];
  scheduledTasks: ScheduledTaskItem[];
  onSaveVaultTask: (task: {
    id?: string;
    title: string;
    completed?: boolean;
    priority?: VaultTaskPriority;
  }) => Promise<VaultTaskItem | null>;
  onDeleteVaultTask: (taskId: string) => Promise<void>;
  onScheduleTask: (title: string, objective: string) => void;
  onRunScheduledNow: (taskId: string) => Promise<void>;
  onTogglePauseScheduled: (task: ScheduledTaskItem) => Promise<void>;
  onDeleteScheduled: (taskId: string) => Promise<void>;
  onRunInBrowser: (directive: string) => void;
}

type UnifiedStatus = 'running' | 'pending' | 'completed' | 'failed';

interface UnifiedTaskRow {
  key: string;
  source: 'vault' | 'job' | 'scheduled';
  sourceLabel: string;
  title: string;
  detail: string;
  status: UnifiedStatus;
  createdAtMs: number;
  rawVault?: VaultTaskItem;
  rawJob?: CloudJobItem;
  rawScheduled?: ScheduledTaskItem;
}

export const EcosystemTasksView: React.FC<EcosystemTasksViewProps> = ({
  vaultTasks,
  cloudJobs,
  scheduledTasks,
  onSaveVaultTask,
  onDeleteVaultTask,
  onScheduleTask,
  onRunScheduledNow,
  onTogglePauseScheduled,
  onDeleteScheduled,
  onRunInBrowser,
}) => {
  const [filter, setFilter] = useState<'all' | UnifiedStatus>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<VaultTaskPriority>('medium');
  const [saving, setSaving] = useState(false);

  const rows = useMemo<UnifiedTaskRow[]>(() => {
    const out: UnifiedTaskRow[] = [];

    for (const j of cloudJobs) {
      out.push({
        key: `job_${j.id}`,
        source: 'job',
        sourceLabel: 'Motor Autónomo',
        title: j.objective,
        detail: j.summary || 'Tarefa executada no motor de navegação.',
        status: j.status === 'running' ? 'running' : j.status === 'failed' ? 'failed' : 'completed',
        createdAtMs: j.finishedAt || j.startedAt,
        rawJob: j,
      });
    }

    for (const st of scheduledTasks) {
      const mapped: UnifiedStatus =
        st.status === 'running'
          ? 'running'
          : st.status === 'failed'
          ? 'failed'
          : st.status === 'completed'
          ? 'completed'
          : 'pending';
      out.push({
        key: `sched_${st.id}`,
        source: 'scheduled',
        sourceLabel: st.mode === 'recurring' ? 'Agendada (recorrente)' : 'Agendada',
        title: st.title,
        detail: st.lastSummary || st.objective,
        status: mapped,
        createdAtMs: st.lastRunAtMs || st.updatedAtMs || st.createdAtMs,
        rawScheduled: st,
      });
    }

    for (const vt of vaultTasks) {
      out.push({
        key: `vault_${vt.id}`,
        source: 'vault',
        sourceLabel: 'Tarefa do Workspace',
        title: vt.title,
        detail: vt.priority === 'high' ? 'Prioridade alta' : vt.priority === 'low' ? 'Prioridade baixa' : 'Prioridade média',
        status: vt.completed ? 'completed' : 'pending',
        createdAtMs: vt.updatedAtMs || vt.createdAtMs,
        rawVault: vt,
      });
    }

    return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [cloudJobs, scheduledTasks, vaultTasks]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      running: rows.filter((r) => r.status === 'running').length,
      pending: rows.filter((r) => r.status === 'pending').length,
      completed: rows.filter((r) => r.status === 'completed').length,
      failed: rows.filter((r) => r.status === 'failed').length,
    }),
    [rows]
  );

  const visibleRows = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)),
    [rows, filter]
  );

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    try {
      await onSaveVaultTask({ title: newTitle.trim(), priority: newPriority, completed: false });
      setNewTitle('');
    } finally {
      setSaving(false);
    }
  };

  const statusLabel = (s: UnifiedStatus) => {
    if (s === 'running') return 'Em execução';
    if (s === 'completed') return 'Concluída';
    if (s === 'failed') return 'Com falha';
    return 'Pendente';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            My Tasks
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Visão unificada das tarefas do Workspace, tarefas agendadas e execuções reais do motor autónomo.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onScheduleTask('', '')}
          className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-[13px] font-semibold text-slate-800 dark:text-neutral-100 cursor-pointer whitespace-nowrap shrink-0"
        >
          Agendar tarefa no servidor
        </button>
      </div>

      {/* Quick Create Task */}
      <form
        onSubmit={handleAddTask}
        className="flex flex-col sm:flex-row gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a]"
      >
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Adicionar nova tarefa ao Workspace..."
          aria-label="Nova tarefa"
          className="flex-1 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 text-[14px] text-slate-900 dark:text-white"
        />
        <select
          aria-label="Prioridade"
          value={newPriority}
          onChange={(e) => setNewPriority(e.target.value as VaultTaskPriority)}
          className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px] text-slate-800 dark:text-neutral-200"
        >
          <option value="low">Baixa</option>
          <option value="medium">Média</option>
          <option value="high">Alta</option>
        </select>
        <button
          type="submit"
          disabled={saving || !newTitle.trim()}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[13.5px] font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Adicionar
        </button>
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#1f1f1f] w-fit max-w-full overflow-x-auto">
        {([
          ['all', `Todas (${counts.all})`],
          ['running', `Em execução (${counts.running})`],
          ['pending', `Pendentes (${counts.pending})`],
          ['completed', `Concluídas (${counts.completed})`],
          ['failed', `Com falha (${counts.failed})`],
        ] as Array<['all' | UnifiedStatus, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[34px] px-3 py-1 rounded-md text-[13px] font-medium tabular-nums cursor-pointer whitespace-nowrap transition-colors ${
              filter === id
                ? 'bg-white dark:bg-[#2c2c2c] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Unified Task List */}
      {visibleRows.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center text-[14px] text-slate-500 dark:text-neutral-400">
          Nenhuma tarefa neste estado.
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
          {visibleRows.map((row) => (
            <div key={row.key} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                {row.source === 'vault' && row.rawVault ? (
                  <button
                    type="button"
                    aria-label={row.rawVault.completed ? `Reabrir ${row.title}` : `Concluir ${row.title}`}
                    onClick={() =>
                      void onSaveVaultTask({
                        id: row.rawVault!.id,
                        title: row.rawVault!.title,
                        priority: row.rawVault!.priority,
                        completed: !row.rawVault!.completed,
                      })
                    }
                    className="mt-0.5 text-slate-500 hover:text-blue-600 dark:text-neutral-400 cursor-pointer shrink-0"
                  >
                    {row.rawVault.completed ? <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Square className="w-4 h-4" />}
                  </button>
                ) : null}

                <div className="min-w-0 space-y-1">
                  <div className={`text-[14.5px] font-semibold ${row.status === 'completed' && row.source === 'vault' ? 'line-through text-slate-400 dark:text-neutral-500' : 'text-slate-900 dark:text-white'}`}>
                    {row.title}
                  </div>
                  <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">
                    <span>{row.sourceLabel}</span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span
                      className={
                        row.status === 'running'
                          ? 'text-blue-600 dark:text-blue-400 font-medium'
                          : row.status === 'completed'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : row.status === 'failed'
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {statusLabel(row.status)}
                    </span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="tabular-nums">{formatRelativeDatePt(row.createdAtMs)}</span>
                  </div>
                  {row.detail && (
                    <p className="text-[13px] text-slate-600 dark:text-neutral-400 line-clamp-2">
                      {row.detail}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRunInBrowser(row.rawScheduled?.objective || row.title)}
                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[12.5px] font-medium text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer whitespace-nowrap"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Executar
                </button>
                {row.source === 'scheduled' && row.rawScheduled && (
                  <>
                    <button
                      type="button"
                      onClick={() => void onRunScheduledNow(row.rawScheduled!.id)}
                      aria-label={`Executar agora ${row.title}`}
                      className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-[#343434] text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTogglePauseScheduled(row.rawScheduled!)}
                      aria-label={row.rawScheduled.status === 'paused' ? `Retomar ${row.title}` : `Pausar ${row.title}`}
                      className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-[#343434] text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteScheduled(row.rawScheduled!.id)}
                      aria-label={`Apagar ${row.title}`}
                      className="min-h-[34px] px-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {row.source === 'vault' && row.rawVault && (
                  <button
                    type="button"
                    onClick={() => void onDeleteVaultTask(row.rawVault!.id)}
                    aria-label={`Apagar tarefa ${row.title}`}
                    className="min-h-[34px] px-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
