import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  Loader2,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_TOOLS_CATALOG,
  MARKETPLACE_CATEGORIES,
} from '../../data/ecosystemCatalog';
import type {
  AgentManifest,
  EcosystemCategoryId,
  EcosystemExecutionResult,
  EcosystemWorkflowItem,
  WorkflowStepDef,
  WorkflowStepKind,
} from '../../types/ecosystem';
import {
  chainWorkflowStepPrompt,
  formatRelativeDatePt,
} from '../../utils/ecosystemHelpers';

interface EcosystemWorkflowsViewProps {
  workflows: EcosystemWorkflowItem[];
  agents: AgentManifest[];
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string | null) => void;
  onSaveWorkflow: (wf: EcosystemWorkflowItem) => void;
  onDeleteWorkflow: (workflowId: string) => void;
  onExecuteStep: (params: {
    step: WorkflowStepDef;
    chainedPrompt: string;
  }) => Promise<EcosystemExecutionResult>;
  onRunInBrowser: (directive: string) => void;
  onSaveWorkflowReport: (params: {
    workflow: EcosystemWorkflowItem;
    initialInput: string;
    stepResults: Array<{ step: WorkflowStepDef; result?: EcosystemExecutionResult; note?: string }>;
  }) => void;
  onMarkWorkflowRun: (workflowId: string, summary: string) => void;
}

const STEP_KIND_LABEL: Record<WorkflowStepKind, string> = {
  agent: 'Agente',
  tool: 'Ferramenta',
  browser: 'Navegador',
};

export const EcosystemWorkflowsView: React.FC<EcosystemWorkflowsViewProps> = ({
  workflows,
  agents,
  selectedWorkflowId,
  onSelectWorkflow,
  onSaveWorkflow,
  onDeleteWorkflow,
  onExecuteStep,
  onRunInBrowser,
  onSaveWorkflowReport,
  onMarkWorkflowRun,
}) => {
  const activeWorkflow = workflows.find((w) => w.id === selectedWorkflowId) || null;

  // Runner state
  const [initialInput, setInitialInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState<number | null>(null);
  const [stepResults, setStepResults] = useState<
    Record<string, { status: 'done' | 'browser' | 'error'; result?: EcosystemExecutionResult; note?: string }>
  >({});
  const [runError, setRunError] = useState<string | null>(null);

  // Builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderTitle, setBuilderTitle] = useState('');
  const [builderCategory, setBuilderCategory] = useState<EcosystemCategoryId>('productivity');
  const [builderDesc, setBuilderDesc] = useState('');
  const [builderSteps, setBuilderSteps] = useState<WorkflowStepDef[]>([
    {
      id: `st_${Date.now()}_1`,
      order: 1,
      title: 'Pesquisar fontes iniciais',
      kind: 'agent',
      targetId: agents[0]?.id || 'research',
      instruction: 'Recolher fontes fiáveis e sintetizar os factos mais relevantes.',
    },
  ]);
  const [builderError, setBuilderError] = useState<string | null>(null);

  const sortedSteps = useMemo(
    () => (activeWorkflow ? [...activeWorkflow.steps].sort((a, b) => a.order - b.order) : []),
    [activeWorkflow]
  );

  const resolveTargetName = (step: WorkflowStepDef) => {
    if (step.kind === 'browser') return 'Motor de Navegação Autónoma';
    if (step.kind === 'agent') return agents.find((a) => a.id === step.targetId)?.name || step.targetId;
    return AI_TOOLS_CATALOG.find((t) => t.id === step.targetId)?.name || step.targetId;
  };

  const resetBuilder = () => {
    setBuilderTitle('');
    setBuilderCategory('productivity');
    setBuilderDesc('');
    setBuilderSteps([
      {
        id: `st_${Date.now()}_1`,
        order: 1,
        title: 'Pesquisar fontes iniciais',
        kind: 'agent',
        targetId: 'research',
        instruction: 'Recolher fontes fiáveis e sintetizar os factos mais relevantes.',
      },
    ]);
    setBuilderError(null);
  };

  const handleAddBuilderStep = () => {
    const nextOrder = builderSteps.length + 1;
    setBuilderSteps((prev) => [
      ...prev,
      {
        id: `st_${Date.now()}_${nextOrder}`,
        order: nextOrder,
        title: `Etapa ${nextOrder}`,
        kind: 'tool',
        targetId: AI_TOOLS_CATALOG[0]?.id || 'website_researcher',
        instruction: 'Analisar os resultados da etapa anterior e organizar conclusões.',
      },
    ]);
  };

  const handleUpdateBuilderStep = (idx: number, patch: Partial<WorkflowStepDef>) => {
    setBuilderSteps((prev) =>
      prev.map((step, i) => {
        if (i !== idx) return step;
        const next = { ...step, ...patch };
        if (patch.kind) {
          if (patch.kind === 'agent') next.targetId = agents[0]?.id || 'research';
          else if (patch.kind === 'tool') next.targetId = AI_TOOLS_CATALOG[0]?.id || 'website_researcher';
          else next.targetId = 'autonomous_browser';
        }
        return next;
      })
    );
  };

  const handleMoveBuilderStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= builderSteps.length) return;
    const copy = [...builderSteps];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setBuilderSteps(copy.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const handleSaveBuilder = (e: React.FormEvent) => {
    e.preventDefault();
    if (builderTitle.trim().length < 3) {
      setBuilderError('Indique um título com pelo menos 3 caracteres.');
      return;
    }
    if (builderSteps.length === 0) {
      setBuilderError('Adicione pelo menos uma etapa ao workflow.');
      return;
    }
    const invalidStep = builderSteps.find((s) => !s.title.trim() || !s.instruction.trim());
    if (invalidStep) {
      setBuilderError('Cada etapa precisa de título e instrução.');
      return;
    }

    const now = Date.now();
    const newWf: EcosystemWorkflowItem = {
      id: `wf_custom_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: builderTitle.trim(),
      category: builderCategory,
      description: builderDesc.trim() || 'Workflow personalizado criado no ecossistema.',
      steps: builderSteps.map((s, i) => ({ ...s, order: i + 1 })),
      isTemplate: false,
      runCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };

    onSaveWorkflow(newWf);
    setShowBuilder(false);
    resetBuilder();
    onSelectWorkflow(newWf.id);
  };

  const handleRunWorkflow = async () => {
    if (!activeWorkflow) return;
    if (initialInput.trim().length < 4) {
      setRunError('Descreva o objetivo ou produto/tema inicial para executar o workflow.');
      return;
    }
    setRunError(null);
    setIsRunning(true);
    setStepResults({});

    const previousOutputs: Array<{ title: string; summary: string }> = [];
    let runningIdx = 0;

    try {
      for (let i = 0; i < sortedSteps.length; i++) {
        runningIdx = i;
        const step = sortedSteps[i];
        setCurrentStepIndex(i);
        const chainedPrompt = chainWorkflowStepPrompt(step, initialInput, previousOutputs);

        if (step.kind === 'browser') {
          setStepResults((prev) => ({
            ...prev,
            [step.id]: {
              status: 'browser',
              note: chainedPrompt,
            },
          }));
          previousOutputs.push({
            title: step.title,
            summary: `Etapa preparada para execução direta no navegador autónomo: ${step.instruction}`,
          });
          continue;
        }

        const result = await onExecuteStep({ step, chainedPrompt });
        setStepResults((prev) => ({
          ...prev,
          [step.id]: {
            status: 'done',
            result,
          },
        }));
        previousOutputs.push({
          title: step.title,
          summary: result.summary,
        });
      }

      const lastSummary =
        previousOutputs[previousOutputs.length - 1]?.summary ||
        `Concluídas ${sortedSteps.length} etapas.`;
      onMarkWorkflowRun(activeWorkflow.id, lastSummary);
    } catch (err: any) {
      const msg = err?.message || 'Erro durante a execução do workflow.';
      setRunError(msg);
      const failedStep = sortedSteps[runningIdx];
      if (failedStep) {
        setStepResults((prev) => ({
          ...prev,
          [failedStep.id]: { status: 'error', note: msg },
        }));
      }
    } finally {
      setIsRunning(false);
      setCurrentStepIndex(null);
    }
  };

  const hasAnyStepOutput = Object.values(stepResults).some((r) => r.status === 'done' || r.status === 'browser');

  if (activeWorkflow) {
    const catLabel =
      MARKETPLACE_CATEGORIES.find((c) => c.id === activeWorkflow.category)?.label ||
      activeWorkflow.category;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2a2a2a]">
          <button
            type="button"
            onClick={() => {
              onSelectWorkflow(null);
              setStepResults({});
              setRunError(null);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#2f2f2f] text-[13px] font-medium text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222222] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar aos workflows
          </button>

          {!activeWorkflow.isTemplate && (
            <button
              type="button"
              onClick={() => {
                onDeleteWorkflow(activeWorkflow.id);
                onSelectWorkflow(null);
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-red-200 dark:border-red-900/50 text-[13px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Eliminar
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-[12.5px] text-slate-500 dark:text-neutral-400">
            {catLabel} · {sortedSteps.length} etapa{sortedSteps.length === 1 ? '' : 's'} · Executado {activeWorkflow.runCount}x
            {activeWorkflow.lastRunAtMs ? ` · Última vez ${formatRelativeDatePt(activeWorkflow.lastRunAtMs)}` : ''}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {activeWorkflow.title}
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            {activeWorkflow.description}
          </p>
        </div>

        {/* Runner Input Box */}
        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3">
          <label className="block space-y-1.5">
            <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
              Objetivo ou ponto de partida
            </span>
            <textarea
              rows={2}
              value={initialInput}
              onChange={(e) => setInitialInput(e.target.value)}
              placeholder="Ex.: Encontrar fornecedores fiáveis de auriculares sem fios em Portugal e comparar margens."
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>

          {runError && (
            <div className="flex items-start gap-2 text-[13px] text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{runError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isRunning}
              onClick={handleRunWorkflow}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {isRunning ? 'A executar etapas...' : 'Executar workflow'}
            </button>

            {hasAnyStepOutput && (
              <button
                type="button"
                onClick={() =>
                  onSaveWorkflowReport({
                    workflow: activeWorkflow,
                    initialInput: initialInput.trim() || activeWorkflow.title,
                    stepResults: sortedSteps.map((step) => ({
                      step,
                      result: stepResults[step.id]?.result,
                      note: stepResults[step.id]?.note,
                    })),
                  })
                }
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-[#343434] text-[13.5px] font-medium text-slate-800 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Gerar relatório completo
              </button>
            )}
          </div>
        </div>

        {/* Ordered Steps List */}
        <div className="space-y-3">
          {sortedSteps.map((step, idx) => {
            const state = stepResults[step.id];
            const isCurrent = isRunning && currentStepIndex === idx;
            return (
              <div
                key={step.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums">
                      Etapa {step.order} · {STEP_KIND_LABEL[step.kind]} · {resolveTargetName(step)}
                    </div>
                    <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      {step.title}
                    </h3>
                    <p className="text-[13px] text-slate-600 dark:text-neutral-400">
                      {step.instruction}
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-blue-600 dark:text-blue-400 font-medium">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Em curso
                      </span>
                    )}
                    {state?.status === 'done' && (
                      <span className="inline-flex items-center gap-1 text-[12.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-4 h-4" />
                        Concluído
                      </span>
                    )}
                    {step.kind === 'browser' && (
                      <button
                        type="button"
                        onClick={() =>
                          onRunInBrowser(
                            state?.note || `${step.title}: ${step.instruction}${initialInput ? ` (${initialInput})` : ''}`
                          )
                        }
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        Executar no Navegador
                      </button>
                    )}
                  </div>
                </div>

                {state?.status === 'done' && state.result && (
                  <div className="pt-3 border-t border-slate-100 dark:border-[#262626] space-y-2.5 text-[13.5px] text-slate-700 dark:text-neutral-300">
                    <p className="leading-relaxed whitespace-pre-line">{state.result.summary}</p>
                    {state.result.sources.length > 0 && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
                        {state.result.sources.slice(0, 4).map((src, sIdx) => (
                          <a
                            key={sIdx}
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[260px]"
                          >
                            {src.title || src.domain || src.url}
                          </a>
                        ))}
                      </div>
                    )}
                    {state.result.browserDirective && (
                      <button
                        type="button"
                        onClick={() => onRunInBrowser(state.result!.browserDirective)}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        Aprofundar esta etapa no Navegador Autónomo
                      </button>
                    )}
                  </div>
                )}

                {state?.status === 'error' && state.note && (
                  <p className="pt-2 border-t border-slate-100 dark:border-[#262626] text-[13px] text-red-600 dark:text-red-400">
                    {state.note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            AI Workflows
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Combine agentes, ferramentas e ações do navegador em sequências automáticas reutilizáveis. O resultado de cada etapa alimenta a etapa seguinte.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowBuilder((v) => !v);
            setBuilderError(null);
          }}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
        >
          {showBuilder ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showBuilder ? 'Fechar criador' : 'Criar workflow'}
        </button>
      </div>

      {/* Custom Workflow Builder */}
      {showBuilder && (
        <form
          onSubmit={handleSaveBuilder}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-4"
        >
          <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
            Novo workflow personalizado
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                Título *
              </span>
              <input
                type="text"
                value={builderTitle}
                onChange={(e) => setBuilderTitle(e.target.value)}
                placeholder="Ex.: Validar novo produto digital"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                Categoria
              </span>
              <select
                value={builderCategory}
                onChange={(e) => setBuilderCategory(e.target.value as EcosystemCategoryId)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {MARKETPLACE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
              Descrição
            </span>
            <input
              type="text"
              value={builderDesc}
              onChange={(e) => setBuilderDesc(e.target.value)}
              placeholder="Para que serve este fluxo de trabalho?"
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                Etapas ({builderSteps.length})
              </span>
              <button
                type="button"
                onClick={handleAddBuilderStep}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar etapa
              </button>
            </div>

            {builderSteps.map((step, idx) => (
              <div
                key={step.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-[#2f2f2f] bg-slate-50 dark:bg-[#141414] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-slate-500 dark:text-neutral-400 tabular-nums">
                    Etapa {idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveBuilderStep(idx, -1)}
                      aria-label="Mover etapa para cima"
                      className="p-1.5 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-[#242424] disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === builderSteps.length - 1}
                      onClick={() => handleMoveBuilderStep(idx, 1)}
                      aria-label="Mover etapa para baixo"
                      className="p-1.5 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-[#242424] disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={builderSteps.length <= 1}
                      onClick={() =>
                        setBuilderSteps((prev) =>
                          prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 }))
                        )
                      }
                      aria-label="Remover etapa"
                      className="p-1.5 rounded text-slate-500 hover:text-red-600 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={step.title}
                    onChange={(e) => handleUpdateBuilderStep(idx, { title: e.target.value })}
                    placeholder="Título da etapa"
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
                  />
                  <select
                    value={step.kind}
                    onChange={(e) =>
                      handleUpdateBuilderStep(idx, { kind: e.target.value as WorkflowStepKind })
                    }
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
                  >
                    <option value="agent">Agente especializado</option>
                    <option value="tool">Ferramenta AI</option>
                    <option value="browser">Navegador autónomo</option>
                  </select>
                  {step.kind === 'agent' ? (
                    <select
                      value={step.targetId}
                      onChange={(e) => handleUpdateBuilderStep(idx, { targetId: e.target.value })}
                      className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
                    >
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  ) : step.kind === 'tool' ? (
                    <select
                      value={step.targetId}
                      onChange={(e) => handleUpdateBuilderStep(idx, { targetId: e.target.value })}
                      className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
                    >
                      {AI_TOOLS_CATALOG.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="min-h-[40px] px-3 flex items-center rounded-lg border border-slate-200 dark:border-[#2f2f2f] text-[13px] text-slate-500 dark:text-neutral-400">
                      Envio ao navegador atual
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  value={step.instruction}
                  onChange={(e) => handleUpdateBuilderStep(idx, { instruction: e.target.value })}
                  placeholder="Instrução clara para esta etapa"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white"
                />
              </div>
            ))}
          </div>

          {builderError && (
            <p className="text-[13px] text-red-600 dark:text-red-400">{builderError}</p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowBuilder(false);
                resetBuilder();
              }}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-[#343434] text-[13.5px] font-medium text-slate-700 dark:text-neutral-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Guardar workflow
            </button>
          </div>
        </form>
      )}

      {/* Workflows Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {workflows.map((wf) => {
          const catLabel =
            MARKETPLACE_CATEGORIES.find((c) => c.id === wf.category)?.label || wf.category;
          return (
            <button
              key={wf.id}
              type="button"
              onClick={() => {
                onSelectWorkflow(wf.id);
                setStepResults({});
                setRunError(null);
              }}
              className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:border-slate-300 dark:hover:border-[#404040] text-left transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="text-[12px] text-slate-500 dark:text-neutral-400">
                  {catLabel} · {wf.isTemplate ? 'Modelo' : 'Personalizado'}
                </div>
                <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white leading-snug">
                  {wf.title}
                </h3>
                <p className="text-[13.5px] text-slate-600 dark:text-neutral-400 leading-relaxed line-clamp-2">
                  {wf.description}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#262626] flex items-center justify-between text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                <span>{wf.steps.length} etapas encadeadas</span>
                <span>Executado {wf.runCount}x</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
