import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Globe,
  Loader2,
  Play,
} from 'lucide-react';
import { MARKETPLACE_CATEGORIES } from '../../data/ecosystemCatalog';
import type {
  AgentManifest,
  AiMemoryProfile,
  EcosystemExecutionResult,
  EcosystemProjectItem,
} from '../../types/ecosystem';
import { EcosystemIcon } from './EcosystemIcon';
import { ExecutionResultPanel } from './ExecutionResultPanel';

interface EcosystemAgentsViewProps {
  agents: AgentManifest[];
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  projects: EcosystemProjectItem[];
  memory: AiMemoryProfile;
  onExecuteAgent: (params: {
    agent: AgentManifest;
    prompt: string;
    fields: Record<string, string>;
    projectId?: string;
    useMemory: boolean;
  }) => Promise<EcosystemExecutionResult>;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
}

export const EcosystemAgentsView: React.FC<EcosystemAgentsViewProps> = ({
  agents,
  selectedAgentId,
  onSelectAgent,
  projects,
  memory,
  onExecuteAgent,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
}) => {
  const activeAgent = agents.find((a) => a.id === selectedAgentId) || null;
  const [prompt, setPrompt] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [projectId, setProjectId] = useState('');
  const [useMemory, setUseMemory] = useState(memory.useMemoryInAgents);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EcosystemExecutionResult | null>(null);

  useEffect(() => {
    setError(null);
    setFields({});
    setPrompt('');
    setResult(null);
    setUseMemory(memory.useMemoryInAgents);
  }, [selectedAgentId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgent) return;
    if (prompt.trim().length < 3) {
      setError('Descreva o seu objetivo para este agente (mínimo 3 caracteres).');
      return;
    }
    setError(null);
    setIsRunning(true);
    try {
      const res = await onExecuteAgent({
        agent: activeAgent,
        prompt: prompt.trim(),
        fields,
        projectId: projectId || undefined,
        useMemory,
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível concluir a execução. Tente novamente.');
    } finally {
      setIsRunning(false);
    }
  };

  if (activeAgent) {
    const categoryLabel =
      MARKETPLACE_CATEGORIES.find((c) => c.id === activeAgent.category)?.label || activeAgent.category;
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onSelectAgent(null)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar aos AI Agents
            </button>
            <div className="flex items-center gap-2.5">
              <EcosystemIcon iconKey={activeAgent.iconKey} className="w-5 h-5 text-slate-800 dark:text-neutral-100" />
              <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
                {activeAgent.name}
              </h1>
            </div>
            <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-3xl">
              {activeAgent.description}
            </p>
            <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">
              <span>{categoryLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{activeAgent.author}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>Saída: {activeAgent.outputFormatHint}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onRunInBrowser(
                prompt.trim() || `${activeAgent.name}: ${activeAgent.objective}`
              )
            }
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-[13px] font-semibold text-slate-800 dark:text-neutral-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4" />
            Abrir no Navegador
          </button>
        </div>

        {/* Capabilities list */}
        <div className="text-[13px] text-slate-600 dark:text-neutral-400">
          <span className="font-semibold text-slate-800 dark:text-neutral-200">Especialidades: </span>
          {activeAgent.capabilities.join(' · ')}
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="agent-prompt"
              className="block text-[13.5px] font-semibold text-slate-900 dark:text-white"
            >
              O que pretende que o {activeAgent.name} execute?
            </label>
            <textarea
              id="agent-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Ex.: ${activeAgent.quickPrompts[0] || activeAgent.objective}`}
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          {activeAgent.quickPrompts.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[12px] font-medium text-slate-500 dark:text-neutral-400">
                Sugestões rápidas
              </div>
              <div className="flex flex-wrap gap-2">
                {activeAgent.quickPrompts.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPrompt(qp)}
                    className="text-left px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#303030] bg-slate-50 dark:bg-[#212121] hover:bg-slate-100 dark:hover:bg-[#2b2b2b] text-[12.5px] text-slate-700 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeAgent.inputFields.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
              {activeAgent.inputFields.map((field) => (
                <div key={field.key} className="space-y-1">
                  <label
                    htmlFor={`agent-field-${field.key}`}
                    className="block text-[12.5px] font-medium text-slate-700 dark:text-neutral-300"
                  >
                    {field.label}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      id={`agent-field-${field.key}`}
                      value={fields[field.key] || ''}
                      onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    >
                      <option value="">Selecionar...</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      id={`agent-field-${field.key}`}
                      rows={2}
                      value={fields[field.key] || ''}
                      onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 py-2 text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  ) : (
                    <input
                      id={`agent-field-${field.key}`}
                      type={field.type === 'url' ? 'url' : 'text'}
                      value={fields[field.key] || ''}
                      onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Context options + submit */}
          <div className="pt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 dark:border-[#262626]">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-[13px] text-slate-700 dark:text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useMemory}
                  onChange={(e) => setUseMemory(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Usar AI Memory ({memory.entries.filter((e) => e.active).length})
              </label>

              <select
                aria-label="Associar a projeto"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5 text-[13px] text-slate-800 dark:text-neutral-200"
              >
                <option value="">Sem projeto associado</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isRunning}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {isRunning ? 'A pesquisar...' : `Executar ${activeAgent.shortName}`}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="p-4 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 flex items-start gap-2.5 text-[13.5px] text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isRunning && (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3 animate-pulse">
            <div className="h-4 w-40 bg-slate-200 dark:bg-[#2a2a2a] rounded" />
            <div className="h-3 w-full bg-slate-200 dark:bg-[#2a2a2a] rounded" />
            <div className="h-3 w-5/6 bg-slate-200 dark:bg-[#2a2a2a] rounded" />
            <div className="h-3 w-2/3 bg-slate-200 dark:bg-[#2a2a2a] rounded" />
          </div>
        )}

        {result && !isRunning && (
          <ExecutionResultPanel
            result={result}
            onRunInBrowser={onRunInBrowser}
            onSaveToWorkspace={onSaveToWorkspace}
            onGenerateReport={onGenerateReport}
            onSaveToMemory={onSaveToMemory}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
          AI Agents
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Escolha um agente especializado para executar pesquisas reais na web, estruturar comparações e relatórios ou continuar diretamente no navegador autónomo.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {agents.map((agent) => {
          const catLabel = MARKETPLACE_CATEGORIES.find((c) => c.id === agent.category)?.label || agent.category;
          const isActive = memory.activeAgentIds.includes(agent.id);
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              className="group p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:border-slate-300 dark:hover:border-[#424242] text-left transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <EcosystemIcon iconKey={agent.iconKey} className="w-5 h-5 text-slate-700 dark:text-neutral-200" />
                  <span className="text-[12px] text-slate-500 dark:text-neutral-400">
                    {isActive ? 'Ativo' : 'Disponível'}
                  </span>
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                    {agent.name}
                  </h2>
                  <div className="text-[12px] text-slate-500 dark:text-neutral-400 mt-0.5">
                    {catLabel}{!agent.isNative ? ' · Personalizado' : ''}
                  </div>
                </div>
                <p className="text-[13px] text-slate-600 dark:text-neutral-400 leading-relaxed line-clamp-3">
                  {agent.description}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-[#262626] flex items-center justify-between text-[13px] font-medium text-blue-600 dark:text-blue-400">
                <span>Abrir agente</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
