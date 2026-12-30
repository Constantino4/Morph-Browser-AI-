import React, { useState } from 'react';
import {
  Calendar,
  Check,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { PersonalAgendaItem } from '../../types/superhub';
import type { EcosystemExecutionResult } from '../../types/ecosystem';
import { ExecutionResultPanel } from './ExecutionResultPanel';

interface PersonalAssistantViewProps {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  items: PersonalAgendaItem[];
  memoryContext: string;
  isVoiceActive: boolean;
  onToggleVoice: () => void;
  onSaveItem: (item: PersonalAgendaItem) => void;
  onDeleteItem: (id: string) => void;
  onSendToVaultTasks: (title: string, priority: 'low' | 'medium' | 'high') => Promise<void>;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
  onNotify: (msg: string) => void;
}

export const PersonalAssistantView: React.FC<PersonalAssistantViewProps> = ({
  apiFetch,
  items,
  memoryContext,
  isVoiceActive,
  onToggleVoice,
  onSaveItem,
  onDeleteItem,
  onSendToVaultTasks,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
  onNotify,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EcosystemExecutionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Agenda form
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PersonalAgendaItem['kind']>('appointment');
  const [dateIso, setDateIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeHint, setTimeHint] = useState('');
  const [priority, setPriority] = useState<PersonalAgendaItem['priority']>('medium');

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const agendaSummary = items
        .filter((i) => !i.completed)
        .slice(0, 10)
        .map((i) => `- [${i.kind}] ${i.title} (${i.dateIso}${i.timeHint ? ` ${i.timeHint}` : ''})`)
        .join('\n');

      const res = await apiFetch('/api/hub/department/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId: 'personal',
          prompt: question.trim(),
          fields: agendaSummary ? { agendaAtual: agendaSummary } : undefined,
          memoryContext: memoryContext || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) throw new Error(data.error || 'Erro ao responder.');
      setResult(data.result);
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar o assistente pessoal.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddAgenda = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const now = Date.now();
    onSaveItem({
      id: `ag_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      kind,
      dateIso,
      ...(timeHint.trim() ? { timeHint: timeHint.trim() } : {}),
      priority,
      completed: false,
      createdAtMs: now,
      updatedAtMs: now,
    });
    setTitle('');
    setTimeHint('');
    onNotify('Item adicionado à agenda pessoal.');
  };

  const sorted = [...items].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return (a.dateIso || '').localeCompare(b.dateIso || '');
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
            <Calendar className="w-4 h-4" />
            <span>Personal Assistant · Agenda, Lembretes &amp; Metas</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Personal Assistant
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
            Organize a sua rotina diária, compromissos e objetivos pessoais com apoio de pesquisa e planeamento inteligente.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleVoice}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg border text-[13px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            isVoiceActive
              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
              : 'border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a]'
          }`}
        >
          <Mic className="w-4 h-4" />
          {isVoiceActive ? 'Conversa por voz ativa' : 'Falar com Assistente'}
        </button>
      </div>

      {/* General Personal Question */}
      <form
        onSubmit={handleAsk}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-3"
      >
        <label htmlFor="personal-q" className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
          Em que posso ajudar hoje?
        </label>
        <textarea
          id="personal-q"
          rows={2}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ex.: Organiza a minha semana equilibrando trabalho, estudo de inglês e exercícios físicos."
          className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px]"
        />
        <div className="flex items-center justify-between gap-3">
          {error ? <span className="text-[13px] text-red-600">{error}</span> : <span className="text-[12px] text-slate-500">Usa a sua agenda ativa como contexto.</span>}
          <button
            type="submit"
            disabled={loading}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Organizar Resposta
          </button>
        </div>
      </form>

      {result && (
        <ExecutionResultPanel
          result={result}
          onRunInBrowser={onRunInBrowser}
          onSaveToWorkspace={onSaveToWorkspace}
          onGenerateReport={onGenerateReport}
          onSaveToMemory={onSaveToMemory}
        />
      )}

      {/* Agenda Manager */}
      <section className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          Agenda pessoal, lembretes e metas
        </h2>
        <form onSubmit={handleAddAgenda} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Novo compromisso, lembrete ou meta"
            className="lg:col-span-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as any)}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
          >
            <option value="appointment">Compromisso</option>
            <option value="reminder">Lembrete</option>
            <option value="goal">Meta pessoal</option>
          </select>
          <input
            type="date"
            value={dateIso}
            onChange={(e) => setDateIso(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px] tabular-nums"
          />
          <input
            type="text"
            value={timeHint}
            onChange={(e) => setTimeHint(e.target.value)}
            placeholder="Hora (ex.: 14:30)"
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px] tabular-nums"
          />
          <div className="flex gap-2">
            <select
              aria-label="Prioridade"
              value={priority}
              onChange={(e) => setPriority(e.target.value as any)}
              className="flex-1 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2 text-[13px]"
            >
              <option value="low">Baixa</option>
              <option value="medium">Média</option>
              <option value="high">Alta</option>
            </select>
            <button
              type="submit"
              className="min-h-[40px] px-3.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </form>

        {sorted.length === 0 ? (
          <p className="text-[13.5px] text-slate-500 dark:text-neutral-400 py-4 text-center">
            A sua agenda está vazia. Adicione compromissos, lembretes ou objetivos acima.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#262626]">
            {sorted.map((item) => (
              <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    aria-label={item.completed ? `Marcar ${item.title} como pendente` : `Concluir ${item.title}`}
                    onClick={() => onSaveItem({ ...item, completed: !item.completed, updatedAtMs: Date.now() })}
                    className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                      item.completed
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-300 dark:border-[#444]'
                    }`}
                  >
                    {item.completed && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <div className="min-w-0">
                    <div className={`text-[14px] font-medium ${item.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                      {item.title}
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums">
                      {item.kind === 'appointment' ? 'Compromisso' : item.kind === 'goal' ? 'Meta' : 'Lembrete'} · {item.dateIso}
                      {item.timeHint ? ` · ${item.timeHint}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onSendToVaultTasks(item.title, item.priority);
                      onNotify('Enviado para My Tasks.');
                    }}
                    className="min-h-[34px] px-2.5 rounded-md border border-slate-200 dark:border-[#343434] text-[12px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
                  >
                    Enviar p/ Tarefas
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar ${item.title}`}
                    onClick={() => onDeleteItem(item.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
