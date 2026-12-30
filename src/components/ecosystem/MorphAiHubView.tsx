import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Globe,
  Loader2,
  Mic,
  Network,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { getSuperHubNavLabel, HUB_EXAMPLE_GOALS } from '../../data/superhubCatalog';
import type { EcosystemExecutionResult, EcosystemReportItem } from '../../types/ecosystem';
import type { HubOrchestrationPlan, HubPlanStep, SuperHubSectionId } from '../../types/superhub';
import { buildHubProjectMarkdown, validateHubObjective } from '../../utils/superhubHelpers';
import { ExecutionResultPanel } from './ExecutionResultPanel';

interface MorphAiHubViewProps {
  plans: HubOrchestrationPlan[];
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  memoryContext: string;
  isVoiceActive: boolean;
  onToggleVoice: () => void;
  onSavePlan: (plan: HubOrchestrationPlan) => void;
  onDeletePlan: (planId: string) => void;
  onSaveUnifiedProject: (params: {
    plan: HubOrchestrationPlan;
    markdown: string;
    report: EcosystemReportItem;
  }) => Promise<void>;
  onOpenDepartment: (deptId: SuperHubSectionId) => void;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
  onNotify: (msg: string) => void;
}

export const MorphAiHubView: React.FC<MorphAiHubViewProps> = ({
  plans,
  apiFetch,
  memoryContext,
  isVoiceActive,
  onToggleVoice,
  onSavePlan,
  onDeletePlan,
  onSaveUnifiedProject,
  onOpenDepartment,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
  onNotify,
}) => {
  const [objective, setObjective] = useState('');
  const [activePlanId, setActivePlanId] = useState<string | null>(plans[0]?.id || null);
  const [planning, setPlanning] = useState(false);
  const [executingAll, setExecutingAll] = useState(false);
  const [runningStepId, setRunningStepId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || null,
    [plans, activePlanId]
  );

  const enabledSteps = activePlan ? activePlan.steps.filter((s) => s.enabled) : [];
  const completedCount = enabledSteps.filter((s) => s.status === 'completed').length;

  const handleGeneratePlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const check = validateHubObjective(objective);
    if (!check.valid) {
      setError(check.error || 'Descreva melhor o seu objetivo.');
      return;
    }
    setError(null);
    setPlanning(true);
    try {
      const res = await apiFetch('/api/hub/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: objective.trim(),
          memoryContext: memoryContext || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'Não foi possível gerar o plano de coordenação.');
      }
      const created: HubOrchestrationPlan = data.plan;
      onSavePlan(created);
      setActivePlanId(created.id);
      setExpandedStepId(created.steps[0]?.id || null);
      onNotify(`Plano criado com ${created.steps.length} etapas selecionadas.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao planear objetivo.');
    } finally {
      setPlanning(false);
    }
  };

  const toggleStepEnabled = (stepId: string) => {
    if (!activePlan) return;
    const nextSteps = activePlan.steps.map((s) =>
      s.id === stepId ? { ...s, enabled: !s.enabled } : s
    );
    onSavePlan({ ...activePlan, steps: nextSteps, updatedAtMs: Date.now() });
  };

  const executeSingleStep = async (
    planSnapshot: HubOrchestrationPlan,
    step: HubPlanStep
  ): Promise<HubOrchestrationPlan> => {
    setRunningStepId(step.id);
    const runningPlan: HubOrchestrationPlan = {
      ...planSnapshot,
      status: 'running',
      steps: planSnapshot.steps.map((s) =>
        s.id === step.id ? { ...s, status: 'running', error: undefined } : s
      ),
      updatedAtMs: Date.now(),
    };
    onSavePlan(runningPlan);

    const priorContext = runningPlan.steps
      .filter((s) => s.order < step.order && s.status === 'completed' && s.result)
      .map((s) => `Etapa ${s.order} (${s.title}):\n${s.result!.summary}`)
      .join('\n\n');

    try {
      const res = await apiFetch('/api/hub/execute-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: runningPlan.userObjective,
          stepTitle: step.title,
          departmentId: step.departmentId,
          instruction: step.instruction,
          previousContext: priorContext || undefined,
          memoryContext: memoryContext || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) {
        throw new Error(data.error || `Falha ao executar "${step.title}".`);
      }

      const nextSteps = runningPlan.steps.map((s) =>
        s.id === step.id
          ? { ...s, status: 'completed' as const, result: data.result as EcosystemExecutionResult, error: undefined }
          : s
      );
      const activeList = nextSteps.filter((s) => s.enabled);
      const allDone = activeList.length > 0 && activeList.every((s) => s.status === 'completed');
      const updatedPlan: HubOrchestrationPlan = {
        ...runningPlan,
        steps: nextSteps,
        status: allDone ? 'completed' : 'partial',
        updatedAtMs: Date.now(),
      };
      onSavePlan(updatedPlan);
      setExpandedStepId(step.id);
      return updatedPlan;
    } catch (err: any) {
      const nextSteps = runningPlan.steps.map((s) =>
        s.id === step.id
          ? { ...s, status: 'failed' as const, error: err?.message || 'Erro de execução.' }
          : s
      );
      const updatedPlan: HubOrchestrationPlan = {
        ...runningPlan,
        steps: nextSteps,
        status: 'partial',
        updatedAtMs: Date.now(),
      };
      onSavePlan(updatedPlan);
      return updatedPlan;
    } finally {
      setRunningStepId(null);
    }
  };

  const handleApproveAndRunAll = async () => {
    if (!activePlan || executingAll) return;
    setExecutingAll(true);
    setError(null);
    let workingPlan: HubOrchestrationPlan = {
      ...activePlan,
      status: 'approved',
      updatedAtMs: Date.now(),
    };
    onSavePlan(workingPlan);

    try {
      for (const step of workingPlan.steps) {
        if (!step.enabled || step.status === 'completed') continue;
        workingPlan = await executeSingleStep(workingPlan, step);
      }
      onNotify('Execução do plano concluída.');
    } finally {
      setExecutingAll(false);
    }
  };

  const handleSaveAsUnifiedProject = async () => {
    if (!activePlan) return;
    setSavingProject(true);
    try {
      const markdown = buildHubProjectMarkdown(activePlan);
      const completed = activePlan.steps.filter((s) => s.enabled && s.result);
      const now = Date.now();
      const report: EcosystemReportItem = {
        id: `rep_hub_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: activePlan.interpretedGoal || activePlan.userObjective.slice(0, 120),
        objective: activePlan.userObjective,
        executiveSummary:
          activePlan.problemSummary ||
          completed.map((s) => s.result?.summary).filter(Boolean).join(' ').slice(0, 600),
        collectedInfo: completed.map((s) => ({
          heading: `${s.order}. ${s.title} (${getSuperHubNavLabel(s.departmentId)})`,
          content: s.result!.summary + '\n\n' + s.result!.sections.map((sec) => `${sec.heading}: ${sec.content}`).join('\n\n'),
        })),
        comparisons: completed.flatMap((s) => s.result!.comparisons).slice(0, 10),
        tables: completed.flatMap((s) => s.result!.tables).slice(0, 6),
        sources: completed.flatMap((s) => s.result!.sources).slice(0, 25),
        conclusions: completed.flatMap((s) => s.result!.conclusions).slice(0, 10),
        recommendations: [
          ...activePlan.humanAttentionPoints,
          ...completed.flatMap((s) => s.result!.recommendations),
        ].slice(0, 12),
        originKind: 'workflow',
        originName: 'Morph AI Hub',
        createdAtMs: now,
        updatedAtMs: now,
      };
      await onSaveUnifiedProject({ plan: activePlan, markdown, report });
      onNotify('Projeto completo guardado no Workspace e nos Relatórios.');
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-2 pb-6 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Network className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Cérebro Central · Orquestração Seletiva</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
          Morph AI Hub
        </h1>
        <p className="text-[14.5px] text-slate-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
          Explique o que pretende alcançar. O AI Hub interpreta o problema, escolhe apenas os departamentos necessários, pede aprovação antes de executar e reúne todos os resultados num único projeto no Workspace.
        </p>
      </div>

      {/* Goal Composer */}
      <form
        onSubmit={handleGeneratePlan}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="hub-objective-input"
            className="block text-[13.5px] font-semibold text-slate-900 dark:text-white"
          >
            Qual é o seu objetivo hoje?
          </label>
          <textarea
            id="hub-objective-input"
            rows={3}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Ex.: Quero abrir uma loja online de acessórios para telemóveis, mas ainda não tenho fornecedores nem estratégia de marketing."
            className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleVoice}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors ${
                isVoiceActive
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#343434] text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-[#242424]'
              }`}
            >
              <Mic className="w-4 h-4" />
              {isVoiceActive ? 'Voz ativa' : 'Ditar por voz'}
            </button>
          </div>

          <button
            type="submit"
            disabled={planning}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Network className="w-4 h-4" />}
            {planning ? 'A analisar e selecionar departamentos…' : 'Criar Plano Inteligente'}
          </button>
        </div>

        {error && (
          <div role="alert" className="text-[13px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        {/* Quick Examples */}
        <div className="pt-2 border-t border-slate-100 dark:border-[#262626] space-y-2">
          <div className="text-[12px] font-medium text-slate-500 dark:text-neutral-400">
            Exemplos práticos para começar:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {HUB_EXAMPLE_GOALS.map((ex) => (
              <button
                key={ex.title}
                type="button"
                onClick={() => setObjective(ex.prompt)}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2d2d2d] hover:bg-slate-50 dark:hover:bg-[#222222] text-left cursor-pointer transition-colors"
              >
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
                  {ex.title}
                </div>
                <div className="text-[12px] text-slate-500 dark:text-neutral-400 line-clamp-1">
                  {ex.prompt}
                </div>
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Active Plan */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <div className="xl:col-span-3 space-y-4">
          {!activePlan ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center space-y-2">
              <p className="text-[14.5px] font-medium text-slate-800 dark:text-neutral-200">
                Nenhum plano ativo selecionado
              </p>
              <p className="text-[13.5px] text-slate-500 dark:text-neutral-400 max-w-md mx-auto">
                Escreva o seu objetivo acima ou escolha um exemplo para o Morph AI Hub preparar um plano seletivo de execução.
              </p>
            </div>
          ) : (
            <section className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-200 dark:divide-[#262626]">
              {/* Plan header */}
              <div className="p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-1.5 min-w-0">
                  <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                    {activePlan.selectedDepartments.length} departamentos selecionados ·{' '}
                    {completedCount}/{enabledSteps.length} etapas concluídas
                  </div>
                  <h2 className="text-[19px] font-semibold text-slate-900 dark:text-white leading-snug">
                    {activePlan.interpretedGoal}
                  </h2>
                  <p className="text-[13.5px] text-slate-600 dark:text-neutral-400 max-w-[70ch] leading-relaxed">
                    {activePlan.problemSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={executingAll || enabledSteps.length === 0}
                    onClick={handleApproveAndRunAll}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {executingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                    {executingAll ? 'A executar plano…' : 'Aprovar e Executar Plano'}
                  </button>
                  <button
                    type="button"
                    disabled={savingProject}
                    onClick={handleSaveAsUnifiedProject}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium text-slate-800 dark:text-neutral-100 cursor-pointer whitespace-nowrap"
                  >
                    {savingProject ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                    Guardar no Workspace
                  </button>
                </div>
              </div>

              {/* Human attention points */}
              {activePlan.humanAttentionPoints.length > 0 && (
                <div className="px-5 py-3.5 bg-amber-50/70 dark:bg-amber-500/10 space-y-1.5">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Pontos que requerem atenção humana
                  </div>
                  <ul className="list-disc pl-5 text-[13px] text-amber-900/90 dark:text-amber-100/90 space-y-0.5">
                    {activePlan.humanAttentionPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Steps */}
              <div className="divide-y divide-slate-100 dark:divide-[#262626]">
                {activePlan.steps.map((step) => {
                  const isRunning = runningStepId === step.id || step.status === 'running';
                  const isExpanded = expandedStepId === step.id;
                  return (
                    <div key={step.id} className={`p-5 space-y-3 ${step.enabled ? '' : 'opacity-60'}`}>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Ativar etapa ${step.order}: ${step.title}`}
                            checked={step.enabled}
                            onChange={() => toggleStepEnabled(step.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                          />
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums">
                              <span className="font-semibold text-slate-700 dark:text-neutral-200">
                                Etapa {step.order}
                              </span>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => onOpenDepartment(step.departmentId)}
                                className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                {getSuperHubNavLabel(step.departmentId)}
                              </button>
                              {step.requiresHumanApproval && (
                                <>
                                  <span>·</span>
                                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                                    Requer confirmação humana
                                  </span>
                                </>
                              )}
                              {step.status === 'completed' && (
                                <>
                                  <span>·</span>
                                  <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Concluída
                                  </span>
                                </>
                              )}
                              {step.status === 'failed' && (
                                <>
                                  <span>·</span>
                                  <span className="text-red-600 dark:text-red-400 font-medium">Falhou</span>
                                </>
                              )}
                            </div>
                            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                              {step.title}
                            </h3>
                            <p className="text-[13px] text-slate-600 dark:text-neutral-400 leading-relaxed">
                              {step.rationale}
                            </p>
                            <p className="text-[12.5px] text-slate-500 dark:text-neutral-500">
                              {step.instruction}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          <button
                            type="button"
                            disabled={!step.enabled || isRunning || executingAll}
                            onClick={() => executeSingleStep(activePlan, step)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[12.5px] font-medium text-slate-800 dark:text-neutral-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isRunning ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : step.status === 'completed' ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            {isRunning ? 'A executar…' : step.status === 'completed' ? 'Refazer' : 'Executar'}
                          </button>

                          {step.browserDirective && (
                            <button
                              type="button"
                              onClick={() => onRunInBrowser(step.browserDirective!)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[12.5px] font-medium text-slate-700 dark:text-neutral-200 cursor-pointer whitespace-nowrap"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              Navegador
                            </button>
                          )}

                          {step.result && (
                            <button
                              type="button"
                              onClick={() => setExpandedStepId(isExpanded ? null : step.id)}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-lg text-[12.5px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                            >
                              {isExpanded ? 'Ocultar' : 'Ver resultado'}
                              <ArrowRight className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>

                      {step.error && (
                        <div className="ml-7 text-[13px] text-red-600 dark:text-red-400">
                          {step.error}
                        </div>
                      )}

                      {step.result && isExpanded && (
                        <div className="pt-2">
                          <ExecutionResultPanel
                            result={step.result}
                            onRunInBrowser={onRunInBrowser}
                            onSaveToWorkspace={onSaveToWorkspace}
                            onGenerateReport={onGenerateReport}
                            onSaveToMemory={onSaveToMemory}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Saved Plans Rail */}
        <aside className="space-y-3">
          <h3 className="text-[14px] font-semibold text-slate-900 dark:text-white">
            Planos guardados ({plans.length})
          </h3>
          {plans.length === 0 ? (
            <p className="text-[13px] text-slate-500 dark:text-neutral-400 border border-dashed border-slate-200 dark:border-[#2f2f2f] rounded-xl p-4">
              Os planos criados ficam guardados localmente e sincronizados na nuvem quando autenticado.
            </p>
          ) : (
            <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
              {plans.map((p) => {
                const selected = p.id === activePlanId;
                const done = p.steps.filter((s) => s.enabled && s.status === 'completed').length;
                const total = p.steps.filter((s) => s.enabled).length;
                return (
                  <div
                    key={p.id}
                    className={`p-3 flex items-start justify-between gap-2 transition-colors ${
                      selected ? 'bg-slate-50 dark:bg-[#222222]' : 'hover:bg-slate-50/60 dark:hover:bg-[#1f1f1f]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePlanId(p.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer space-y-0.5"
                    >
                      <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {p.interpretedGoal || p.userObjective}
                      </div>
                      <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums">
                        {done}/{total} etapas · {p.selectedDepartments.length} depts
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar plano ${p.interpretedGoal}`}
                      onClick={() => {
                        onDeletePlan(p.id);
                        if (activePlanId === p.id) setActivePlanId(null);
                      }}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
