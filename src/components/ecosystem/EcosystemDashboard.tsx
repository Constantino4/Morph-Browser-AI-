import React, { useMemo } from 'react';
import { ArrowRight, Check, Globe } from 'lucide-react';
import { USER_GOALS } from '../../data/ecosystemCatalog';
import type {
  AgentManifest,
  AiMemoryProfile,
  EcosystemActivityItem,
  EcosystemProjectItem,
  EcosystemReportItem,
  EcosystemSectionId,
  EcosystemWorkflowItem,
  ToolManifest,
  UserGoalId,
} from '../../types/ecosystem';
import type { SuperHubSectionId } from '../../types/superhub';
import { computeRecommendationsForGoals, formatRelativeDatePt } from '../../utils/ecosystemHelpers';
import { EcosystemIcon } from './EcosystemIcon';

interface EcosystemDashboardProps {
  agents: AgentManifest[];
  tools: ToolManifest[];
  workflows: EcosystemWorkflowItem[];
  projects: EcosystemProjectItem[];
  reports: EcosystemReportItem[];
  pendingTasksCount: number;
  runningJobsCount: number;
  notesCount: number;
  memory: AiMemoryProfile;
  activity: EcosystemActivityItem[];
  onToggleGoal: (goalId: UserGoalId) => void;
  onNavigateSection: (section: SuperHubSectionId) => void;
  onOpenAgent: (agentId: string) => void;
  onOpenTool: (toolId: string) => void;
  onOpenWorkflow: (workflowId: string) => void;
  onOpenBrowserChat: () => void;
}

export const EcosystemDashboard: React.FC<EcosystemDashboardProps> = ({
  agents,
  tools,
  workflows,
  projects,
  reports,
  pendingTasksCount,
  runningJobsCount,
  notesCount,
  memory,
  activity,
  onToggleGoal,
  onNavigateSection,
  onOpenAgent,
  onOpenTool,
  onOpenWorkflow,
  onOpenBrowserChat,
}) => {
  const recommendations = useMemo(
    () => computeRecommendationsForGoals(memory.selectedGoals, USER_GOALS, agents, tools),
    [memory.selectedGoals, agents, tools]
  );

  const recommendedWorkflows = useMemo(() => {
    const picked = recommendations.workflowIds
      .map((id) => workflows.find((w) => w.id === id))
      .filter(Boolean) as EcosystemWorkflowItem[];
    return picked.length > 0 ? picked : workflows.slice(0, 3);
  }, [recommendations.workflowIds, workflows]);

  const metrics = [
    { label: 'Projetos ativos', value: projects.filter((p) => p.status === 'active').length, action: () => onNavigateSection('workspace') },
    { label: 'Tarefas pendentes', value: pendingTasksCount + runningJobsCount, action: () => onNavigateSection('tasks') },
    { label: 'Relatórios guardados', value: reports.length, action: () => onNavigateSection('reports') },
    { label: 'Notas sincronizadas', value: notesCount, action: () => onNavigateSection('workspace') },
  ];

  return (
    <div className="space-y-8">
      {/* Intro Banner */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-6 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
            Morph Browser AI · Ecossistema Integrado
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            O seu centro de agentes, ferramentas e trabalho inteligente
          </h1>
          <p className="text-[14.5px] text-slate-600 dark:text-neutral-400 leading-relaxed">
            Escolha os seus objetivos abaixo para receber recomendações imediatas de agentes, ferramentas e workflows. O motor de navegação autónoma mantém-se sempre disponível em um clique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateSection('ai_hub')}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <EcosystemIcon iconKey="network" className="w-4 h-4" />
            Abrir Morph AI Hub
          </button>
          <button
            type="button"
            onClick={onOpenBrowserChat}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] hover:bg-slate-50 dark:hover:bg-[#222222] text-slate-900 dark:text-white text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-4 h-4" />
            Navegador Autónomo
          </button>
        </div>
      </div>

      {/* Real Summary Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2f2f2f] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2f2f2f] bg-white dark:bg-[#1a1a1a]">
        {metrics.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={m.action}
            className="p-4 sm:p-5 text-left hover:bg-slate-50 dark:hover:bg-[#222222] transition-colors cursor-pointer first:rounded-t-xl lg:first:rounded-l-xl lg:first:rounded-tr-none last:rounded-b-xl lg:last:rounded-r-xl lg:last:rounded-bl-none"
          >
            <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">{m.label}</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {m.value}
            </div>
          </button>
        ))}
      </div>

      {/* Personalization Goal Picker */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Quais são os seus objetivos?
            </h2>
            <p className="text-[13.5px] text-slate-500 dark:text-neutral-400">
              Selecione um ou mais objetivos para personalizar as recomendações e o contexto dos agentes.
            </p>
          </div>
          {memory.selectedGoals.length > 0 && (
            <span className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
              {memory.selectedGoals.length} selecionado{memory.selectedGoals.length > 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {USER_GOALS.map((goal) => {
            const active = memory.selectedGoals.includes(goal.id);
            return (
              <button
                key={goal.id}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleGoal(goal.id)}
                className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-500/10'
                    : 'border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:bg-slate-50 dark:hover:bg-[#222222]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white leading-snug">
                    {goal.label}
                  </div>
                  <p className="mt-1 text-[12px] text-slate-500 dark:text-neutral-400 leading-relaxed line-clamp-2">
                    {goal.description}
                  </p>
                </div>
                {active && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Recommended Agents */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
            Agentes recomendados para si
          </h2>
          <button
            type="button"
            onClick={() => onNavigateSection('agents')}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            Ver todos os {agents.length} agentes
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {recommendations.agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => onOpenAgent(agent.id)}
              className="group p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:border-slate-300 dark:hover:border-[#404040] text-left transition-colors cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <EcosystemIcon iconKey={agent.iconKey} className="w-5 h-5 text-slate-700 dark:text-neutral-200" />
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
                <div className="font-semibold text-[15px] text-slate-900 dark:text-white">
                  {agent.name}
                </div>
                <p className="text-[13px] text-slate-600 dark:text-neutral-400 leading-relaxed line-clamp-2">
                  {agent.tagline}
                </p>
              </div>
              <div className="text-[12px] text-slate-500 dark:text-neutral-400">
                {agent.capabilities.length} capacidades · Web real
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recommended Tools + Workflows Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Ferramentas sugeridas
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('tools')}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Biblioteca completa ({tools.length})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {recommendations.tools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onOpenTool(tool.id)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#222222] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <EcosystemIcon iconKey={tool.iconKey} className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                      {tool.name}
                    </div>
                    <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 truncate">
                      {tool.description}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Workflows rápidos
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('workflows')}
              className="text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Ver todos
            </button>
          </div>
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {recommendedWorkflows.map((wf) => (
              <button
                key={wf.id}
                type="button"
                onClick={() => onOpenWorkflow(wf.id)}
                className="w-full p-4 text-left hover:bg-slate-50 dark:hover:bg-[#222222] transition-colors cursor-pointer space-y-1"
              >
                <div className="text-[14px] font-semibold text-slate-900 dark:text-white leading-snug">
                  {wf.title}
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 line-clamp-2">
                  {wf.description}
                </div>
                <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums pt-0.5">
                  {wf.steps.length} etapas · Executado {wf.runCount}x
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
            Atividade recente
          </h2>
          {activity.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateSection('memory')}
              className="text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Ver registo completo
            </button>
          )}
        </div>

        {activity.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center space-y-2">
            <p className="text-[14px] text-slate-600 dark:text-neutral-400">
              Ainda não registou execuções no ecossistema.
            </p>
            <button
              type="button"
              onClick={() => onNavigateSection('agents')}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold cursor-pointer"
            >
              Experimentar o primeiro agente
            </button>
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {activity.slice(0, 6).map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-slate-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[12px] text-slate-500 dark:text-neutral-400 truncate">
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
