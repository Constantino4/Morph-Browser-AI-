import React, { useState } from 'react';
import {
  Check,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { USER_GOALS } from '../../data/ecosystemCatalog';
import type {
  AiMemoryEntry,
  AiMemoryProfile,
  EcosystemActivityItem,
  UserGoalId,
} from '../../types/ecosystem';
import { formatRelativeDatePt } from '../../utils/ecosystemHelpers';

interface EcosystemMemoryViewProps {
  memory: AiMemoryProfile;
  activity: EcosystemActivityItem[];
  onToggleUseMemory: (enabled: boolean) => void;
  onToggleGoal: (goalId: UserGoalId) => void;
  onAddEntry: (entry: Omit<AiMemoryEntry, 'id' | 'updatedAtMs'>) => void;
  onToggleEntryActive: (entryId: string) => void;
  onDeleteEntry: (entryId: string) => void;
  onOpenSettings: () => void;
}

const ENTRY_CATEGORIES: Array<{ value: AiMemoryEntry['category']; label: string }> = [
  { value: 'preference', label: 'Preferência' },
  { value: 'project', label: 'Projeto' },
  { value: 'research', label: 'Pesquisa' },
  { value: 'context', label: 'Contexto profissional' },
];

const ENTRY_CATEGORY_LABEL: Record<AiMemoryEntry['category'], string> = {
  preference: 'Preferência',
  project: 'Projeto',
  research: 'Pesquisa',
  context: 'Contexto',
};

export const EcosystemMemoryView: React.FC<EcosystemMemoryViewProps> = ({
  memory,
  activity,
  onToggleUseMemory,
  onToggleGoal,
  onAddEntry,
  onToggleEntryActive,
  onDeleteEntry,
  onOpenSettings,
}) => {
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [category, setCategory] = useState<AiMemoryEntry['category']>('preference');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !value.trim()) {
      setError('Preencha o título e o detalhe da memória.');
      return;
    }
    onAddEntry({
      label: label.trim().slice(0, 80),
      value: value.trim().slice(0, 500),
      category,
      active: true,
    });
    setLabel('');
    setValue('');
    setError(null);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            AI Memory e Privacidade
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Controle total sobre o contexto que os agentes podem usar. Pode ativar, desativar ou apagar qualquer preferência a qualquer momento.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleUseMemory(!memory.useMemoryInAgents)}
          aria-pressed={memory.useMemoryInAgents}
          className={`min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            memory.useMemoryInAgents
              ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
              : 'bg-white dark:bg-[#1a1a1a] text-slate-700 dark:text-neutral-300 border-slate-300 dark:border-[#343434]'
          }`}
        >
          {memory.useMemoryInAgents ? <Check className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          {memory.useMemoryInAgents ? 'Memória ativa nos agentes' : 'Memória desativada'}
        </button>
      </div>

      {/* Selected Goals */}
      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          Objetivos configurados
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {USER_GOALS.map((g) => {
            const active = memory.selectedGoals.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleGoal(g.id)}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-500/10'
                    : 'border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:bg-slate-50 dark:hover:bg-[#222222]'
                }`}
              >
                <span className="text-[13px] font-medium text-slate-900 dark:text-white">
                  {g.label}
                </span>
                {active && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Memory Entries CRUD */}
      <section className="space-y-4">
        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          Preferências e contexto guardados ({memory.entries.length})
        </h2>

        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Título (ex.: Mercado-alvo)"
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AiMemoryEntry['category'])}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white"
            >
              {ENTRY_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Adicionar à memória
            </button>
          </div>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Detalhe (ex.: Foco em fornecedores da Europa e vendas B2B em português)"
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white"
          />
          {error && <p className="text-[13px] text-red-600 dark:text-red-400">{error}</p>}
        </form>

        {memory.entries.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center text-[13.5px] text-slate-500 dark:text-neutral-400">
            Nenhuma preferência guardada. Pode adicionar acima ou clicar em &ldquo;Guardar na Memória&rdquo; após executar qualquer agente ou ferramenta.
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {memory.entries.map((entry) => (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-[14px] font-semibold text-slate-900 dark:text-white">
                      {entry.label}
                    </span>
                    <span className="text-[12px] text-slate-500 dark:text-neutral-400">
                      {ENTRY_CATEGORY_LABEL[entry.category]} · {formatRelativeDatePt(entry.updatedAtMs)}
                    </span>
                  </div>
                  <p className="text-[13.5px] text-slate-600 dark:text-neutral-300 leading-relaxed">
                    {entry.value}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-pressed={entry.active}
                    onClick={() => onToggleEntryActive(entry.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-[12.5px] font-medium border cursor-pointer whitespace-nowrap ${
                      entry.active
                        ? 'border-emerald-600/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                        : 'border-slate-300 dark:border-[#343434] text-slate-600 dark:text-neutral-400'
                    }`}
                  >
                    {entry.active ? 'Ativa' : 'Inativa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    aria-label={`Eliminar memória ${entry.label}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Security & Privacy Overview */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              Segurança, Privacidade e Controlo
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-300 dark:border-[#343434] text-[13px] font-medium text-slate-700 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            Abrir Definições e Cofre
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13.5px] text-slate-600 dark:text-neutral-300">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#141414] space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">Dados isolados por conta</div>
            <p className="text-[13px] text-slate-500 dark:text-neutral-400">
              Projetos, relatórios, workflows e memória são protegidos por regras Firestore exclusivas do seu utilizador autenticado.
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#141414] space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">Confirmação obrigatória em ações sensíveis</div>
            <p className="text-[13px] text-slate-500 dark:text-neutral-400">
              Pagamentos, compras, envio de mensagens e submissões finais exigem sempre autorização explícita no navegador autónomo.
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#141414] space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">Sem palavras-passe no chat</div>
            <p className="text-[13px] text-slate-500 dark:text-neutral-400">
              Credenciais são geridas exclusivamente através do cofre seguro nas definições e nunca enviadas para instruções de memória.
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#141414] space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">Controlo total da memória</div>
            <p className="text-[13px] text-slate-500 dark:text-neutral-400">
              Nenhuma execução utiliza preferências se a opção global estiver desativada ou se uma entrada estiver inativa.
            </p>
          </div>
        </div>
      </section>

      {/* Activity Audit Log */}
      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          Registo de atividade ({activity.length})
        </h2>
        {activity.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center text-[13.5px] text-slate-500 dark:text-neutral-400">
            Sem registos de execução ainda.
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {activity.slice(0, 30).map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-slate-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 truncate">
                    {item.detail}
                  </div>
                </div>
                <span className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums shrink-0">
                  {formatRelativeDatePt(item.createdAtMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
