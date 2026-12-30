import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ChevronDown,
  Globe,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {
  AI_TOOLS_CATALOG,
  NATIVE_AGENTS,
  USER_GOALS,
} from '../../data/ecosystemCatalog';
import {
  ALL_SUPERHUB_NAV_ITEMS,
  SUPERHUB_NAV_CATEGORIES,
} from '../../data/superhubCatalog';
import type {
  CloudJobItem,
  ScheduledTaskItem,
  StudioRuntime,
  VaultNoteItem,
  VaultTaskItem,
  VaultTaskPriority,
} from '../../types/agent';
import type {
  AgentManifest,
  AiMemoryEntry,
  AiMemoryProfile,
  EcosystemActivityItem,
  EcosystemExecutionResult,
  EcosystemProjectItem,
  EcosystemReportItem,
  EcosystemWorkflowItem,
  ToolManifest,
  UserGoalId,
  WorkflowStepDef,
} from '../../types/ecosystem';
import type {
  CreatorAssetRecord,
  DataAnalysisSession,
  FinanceLedgerEntry,
  HubOrchestrationPlan,
  MeetingNoteRecord,
  PersonalAgendaItem,
  SpecialistDepartmentId,
  SuperHubSectionId,
} from '../../types/superhub';
import {
  appendCloudActivity,
  deleteCloudProject,
  deleteCloudReport,
  deleteCloudWorkflow,
  fetchCloudEcosystemAll,
  loadLocalEcosystemState,
  saveLocalActivity,
  saveLocalCustomAgents,
  saveLocalMemory,
  saveLocalProjects,
  saveLocalReports,
  saveLocalWorkflows,
  upsertCloudMemoryProfile,
  upsertCloudProject,
  upsertCloudReport,
  upsertCloudWorkflow,
} from '../../services/ecosystemPersistence';
import {
  deleteCloudAgendaItem,
  deleteCloudFinanceEntry,
  deleteCloudHubPlan,
  deleteCloudMeetingNote,
  fetchCloudSuperHubAll,
  loadLocalSuperHubState,
  saveLocalAgenda,
  saveLocalCreatorAssets,
  saveLocalDataSessions,
  saveLocalFinance,
  saveLocalHubPlans,
  saveLocalMeetings,
  saveLocalSavingsGoal,
  upsertCloudAgendaItem,
  upsertCloudDataSession,
  upsertCloudFinanceEntry,
  upsertCloudHubPlan,
  upsertCloudMeetingNote,
} from '../../services/superhubPersistence';
import {
  buildReportFromResult,
  formatActiveMemoryContext,
} from '../../utils/ecosystemHelpers';
import { filterNavCategories } from '../../utils/superhubHelpers';
import { EcosystemIcon } from './EcosystemIcon';
import { EcosystemDashboard } from './EcosystemDashboard';
import { EcosystemAgentsView } from './EcosystemAgentsView';
import { EcosystemToolsView } from './EcosystemToolsView';
import { EcosystemWorkspaceView } from './EcosystemWorkspaceView';
import { EcosystemTasksView } from './EcosystemTasksView';
import { EcosystemReportsView } from './EcosystemReportsView';
import { EcosystemMarketplaceView } from './EcosystemMarketplaceView';
import { EcosystemWorkflowsView } from './EcosystemWorkflowsView';
import { EcosystemMemoryView } from './EcosystemMemoryView';
import { MorphAiHubView } from './MorphAiHubView';
import { CreatorStudioView } from './CreatorStudioView';
import { DocumentStudioView } from './DocumentStudioView';
import { PersonalAssistantView } from './PersonalAssistantView';
import {
  AiMeetingAssistantView,
  AiTranslatorView,
  AiVisionView,
  AiVoiceView,
} from './VisionTranslatorMeetingView';
import { DepartmentSpecialistView } from './DepartmentSpecialistView';
import { StudioBridgeView } from './StudioBridgeView';

const DataIntelligenceView = lazy(() =>
  import('./DataIntelligenceView').then((m) => ({ default: m.DataIntelligenceView }))
);
const FinanceOrganizerView = lazy(() =>
  import('./FinanceOrganizerView').then((m) => ({ default: m.FinanceOrganizerView }))
);

const SPECIALIST_IDS = new Set<string>([
  'business_center',
  'academy',
  'shopping',
  'travel',
  'communication',
  'career',
  'health',
  'legal',
]);

interface EcosystemHubProps {
  currentUser: User | null;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  vaultNotes: VaultNoteItem[];
  vaultTasks: VaultTaskItem[];
  cloudJobs: CloudJobItem[];
  scheduledTasks: ScheduledTaskItem[];
  onSaveVaultNote: (note: {
    id?: string;
    title: string;
    folder: string;
    content: string;
    pinned?: boolean;
    source?: 'manual' | 'chat' | 'scheduler' | 'workspace';
  }) => Promise<VaultNoteItem | null>;
  onSaveVaultTask: (task: {
    id?: string;
    title: string;
    completed?: boolean;
    priority?: VaultTaskPriority;
  }) => Promise<VaultTaskItem | null>;
  onDeleteVaultTask: (taskId: string) => Promise<void>;
  onOpenVaultNote: (noteId?: string) => void;
  onScheduleTask: (title: string, objective: string) => void;
  onRunScheduledNow: (taskId: string) => Promise<void>;
  onTogglePauseScheduled: (task: ScheduledTaskItem) => Promise<void>;
  onDeleteScheduled: (taskId: string) => Promise<void>;
  onRunInBrowser: (directive: string) => void;
  onOpenSettings: () => void;
  isVoiceActive?: boolean;
  onToggleVoice?: () => void;
  hasWorkspaceLiveToken?: boolean;
  onConnectGoogleWorkspace?: () => void;
  onOpenCodeStudio?: (title: string, prompt: string, runtime: StudioRuntime) => void;
  onCloseHub: () => void;
}

export const EcosystemHub: React.FC<EcosystemHubProps> = ({
  currentUser,
  apiFetch,
  vaultNotes,
  vaultTasks,
  cloudJobs,
  scheduledTasks,
  onSaveVaultNote,
  onSaveVaultTask,
  onDeleteVaultTask,
  onOpenVaultNote,
  onScheduleTask,
  onRunScheduledNow,
  onTogglePauseScheduled,
  onDeleteScheduled,
  onRunInBrowser,
  onOpenSettings,
  isVoiceActive = false,
  onToggleVoice = () => {},
  hasWorkspaceLiveToken = false,
  onConnectGoogleWorkspace = () => {},
  onOpenCodeStudio = () => {},
  onCloseHub,
}) => {
  const initialLocal = useMemo(() => loadLocalEcosystemState(), []);
  const initialSuper = useMemo(() => loadLocalSuperHubState(), []);

  const [section, setSection] = useState<SuperHubSectionId>('dashboard');
  const [navQuery, setNavQuery] = useState('');
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [mobileDeptPickerOpen, setMobileDeptPickerOpen] = useState(false);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);

  const [projects, setProjects] = useState<EcosystemProjectItem[]>(initialLocal.projects);
  const [reports, setReports] = useState<EcosystemReportItem[]>(initialLocal.reports);
  const [workflows, setWorkflows] = useState<EcosystemWorkflowItem[]>(initialLocal.workflows);
  const [memory, setMemory] = useState<AiMemoryProfile>(initialLocal.memory);
  const [activity, setActivity] = useState<EcosystemActivityItem[]>(initialLocal.activity);
  const [customAgents, setCustomAgents] = useState<AgentManifest[]>(initialLocal.customAgents);

  // Phase 2 Super Hub State
  const [hubPlans, setHubPlans] = useState<HubOrchestrationPlan[]>(initialSuper.hubPlans);
  const [agendaItems, setAgendaItems] = useState<PersonalAgendaItem[]>(initialSuper.agenda);
  const [financeEntries, setFinanceEntries] = useState<FinanceLedgerEntry[]>(initialSuper.financeEntries);
  const [savingsGoal, setSavingsGoal] = useState<number>(initialSuper.savingsGoal);
  const [meetings, setMeetings] = useState<MeetingNoteRecord[]>(initialSuper.meetings);
  const [dataSessions, setDataSessions] = useState<DataAnalysisSession[]>(initialSuper.dataSessions);
  const [creatorAssets, setCreatorAssets] = useState<CreatorAssetRecord[]>(initialSuper.creatorAssets);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const allAgents = useMemo(() => [...NATIVE_AGENTS, ...customAgents], [customAgents]);
  const activeMemoryContext = useMemo(
    () => (memory.useMemoryInAgents ? formatActiveMemoryContext(memory, USER_GOALS) : ''),
    [memory]
  );

  const filteredCategories = useMemo(
    () => filterNavCategories(SUPERHUB_NAV_CATEGORIES, navQuery),
    [navQuery]
  );

  // Sync Phase 1 + Phase 2 collections from Firestore on verified login
  useEffect(() => {
    let cancelled = false;
    if (!currentUser?.emailVerified) return;
    fetchCloudEcosystemAll(currentUser)
      .then((cloud) => {
        if (cancelled || !cloud) return;
        if (cloud.projects.length > 0) {
          setProjects(cloud.projects);
          saveLocalProjects(cloud.projects);
        }
        if (cloud.reports.length > 0) {
          setReports(cloud.reports);
          saveLocalReports(cloud.reports);
        }
        if (cloud.workflows.length > 0) {
          setWorkflows(cloud.workflows);
          saveLocalWorkflows(cloud.workflows);
        }
        if (cloud.memory) {
          setMemory(cloud.memory);
          saveLocalMemory(cloud.memory);
        }
        if (cloud.activity.length > 0) {
          setActivity(cloud.activity);
          saveLocalActivity(cloud.activity);
        }
      })
      .catch(() => {});

    fetchCloudSuperHubAll(currentUser)
      .then((cloud) => {
        if (cancelled || !cloud) return;
        if (cloud.hubPlans.length > 0) {
          setHubPlans(cloud.hubPlans);
          saveLocalHubPlans(cloud.hubPlans);
        }
        if (cloud.agenda.length > 0) {
          setAgendaItems(cloud.agenda);
          saveLocalAgenda(cloud.agenda);
        }
        if (cloud.financeEntries.length > 0) {
          setFinanceEntries(cloud.financeEntries);
          saveLocalFinance(cloud.financeEntries);
        }
        if (cloud.meetings.length > 0) {
          setMeetings(cloud.meetings);
          saveLocalMeetings(cloud.meetings);
        }
        if (cloud.dataSessions.length > 0) {
          setDataSessions(cloud.dataSessions);
          saveLocalDataSessions(cloud.dataSessions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const logActivity = useCallback(
    (entry: Omit<EcosystemActivityItem, 'id' | 'createdAtMs'>) => {
      const item: EcosystemActivityItem = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAtMs: Date.now(),
        ...entry,
      };
      setActivity((prev) => {
        const next = [item, ...prev].slice(0, 80);
        saveLocalActivity(next);
        return next;
      });
      if (currentUser?.emailVerified) {
        void appendCloudActivity(currentUser, item).catch(() => {});
      }
    },
    [currentUser]
  );

  const persistMemory = useCallback(
    (next: AiMemoryProfile) => {
      setMemory(next);
      saveLocalMemory(next);
      if (currentUser?.emailVerified) {
        void upsertCloudMemoryProfile(currentUser, next).catch(() => {});
      }
    },
    [currentUser]
  );

  const handleToggleGoal = (goalId: UserGoalId) => {
    const exists = memory.selectedGoals.includes(goalId);
    const nextGoals = exists
      ? memory.selectedGoals.filter((id) => id !== goalId)
      : [...memory.selectedGoals, goalId];
    persistMemory({ ...memory, selectedGoals: nextGoals, updatedAtMs: Date.now() });
  };

  const handleToggleActiveAgent = (agentId: string) => {
    const exists = memory.activeAgentIds.includes(agentId);
    const nextIds = exists
      ? memory.activeAgentIds.filter((id) => id !== agentId)
      : [...memory.activeAgentIds, agentId];
    persistMemory({ ...memory, activeAgentIds: nextIds, updatedAtMs: Date.now() });
  };

  const handleCreateCustomAgent = (agent: AgentManifest) => {
    const nextAgents = [agent, ...customAgents];
    setCustomAgents(nextAgents);
    saveLocalCustomAgents(nextAgents);
    persistMemory({
      ...memory,
      activeAgentIds: Array.from(new Set([...memory.activeAgentIds, agent.id])),
      updatedAtMs: Date.now(),
    });
    logActivity({ kind: 'agent', title: `Agente registado: ${agent.name}`, detail: agent.objective, status: 'completed' });
    notify(`Agente "${agent.name}" registado e ativado.`);
  };

  const handleDeleteCustomAgent = (agentId: string) => {
    const nextAgents = customAgents.filter((a) => a.id !== agentId);
    setCustomAgents(nextAgents);
    saveLocalCustomAgents(nextAgents);
    if (selectedAgentId === agentId) setSelectedAgentId(null);
    persistMemory({
      ...memory,
      activeAgentIds: memory.activeAgentIds.filter((id) => id !== agentId),
      updatedAtMs: Date.now(),
    });
    notify('Agente personalizado removido.');
  };

  const handleExecuteAgent = async (params: {
    agent: AgentManifest;
    prompt: string;
    fields: Record<string, string>;
    projectId?: string;
    useMemory: boolean;
  }): Promise<EcosystemExecutionResult> => {
    const res = await apiFetch('/api/ecosystem/agent/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: params.agent.isNative ? params.agent.id : 'custom',
        customAgent: params.agent.isNative ? undefined : params.agent,
        prompt: params.prompt,
        fields: params.fields,
        memoryContext: params.useMemory ? activeMemoryContext || undefined : undefined,
        projectId: params.projectId || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.result) {
      logActivity({ kind: 'agent', title: `Falha em ${params.agent.name}`, detail: data.error || params.prompt.slice(0, 120), status: 'failed', projectId: params.projectId });
      throw new Error(data.error || 'Não foi possível executar o agente.');
    }
    logActivity({ kind: 'agent', title: params.agent.name, detail: params.prompt.slice(0, 160), status: 'completed', projectId: params.projectId });
    return data.result;
  };

  const handleExecuteTool = async (params: {
    tool: ToolManifest;
    fields: Record<string, string>;
    projectId?: string;
    useMemory: boolean;
  }): Promise<EcosystemExecutionResult> => {
    const res = await apiFetch('/api/ecosystem/tool/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolId: params.tool.id,
        fields: params.fields,
        memoryContext: params.useMemory ? activeMemoryContext || undefined : undefined,
        projectId: params.projectId || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.result) {
      logActivity({ kind: 'tool', title: `Falha em ${params.tool.name}`, detail: data.error || params.tool.description, status: 'failed', projectId: params.projectId });
      throw new Error(data.error || 'Não foi possível executar a ferramenta.');
    }
    logActivity({ kind: 'tool', title: params.tool.name, detail: data.result.objective.slice(0, 160), status: 'completed', projectId: params.projectId });
    return data.result;
  };

  const handleExecuteWorkflowStep = async (params: {
    step: WorkflowStepDef;
    chainedPrompt: string;
  }): Promise<EcosystemExecutionResult> => {
    const res = await apiFetch('/api/ecosystem/workflow/step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stepTitle: params.step.title,
        stepKind: params.step.kind,
        targetId: params.step.targetId,
        chainedPrompt: params.chainedPrompt,
        memoryContext: activeMemoryContext || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.result) throw new Error(data.error || `Erro na etapa "${params.step.title}".`);
    return data.result;
  };

  const saveReport = useCallback(
    (report: EcosystemReportItem) => {
      setReports((prev) => {
        const next = [report, ...prev.filter((r) => r.id !== report.id)];
        saveLocalReports(next);
        return next;
      });
      if (currentUser?.emailVerified) {
        void upsertCloudReport(currentUser, report).catch(() => {});
      }
      if (report.projectId) {
        setProjects((prev) => {
          const next = prev.map((p) => {
            if (p.id !== report.projectId) return p;
            const updated: EcosystemProjectItem = {
              ...p,
              savedReportIds: Array.from(new Set([report.id, ...p.savedReportIds])),
              updatedAtMs: Date.now(),
            };
            if (currentUser?.emailVerified) void upsertCloudProject(currentUser, updated).catch(() => {});
            return updated;
          });
          saveLocalProjects(next);
          return next;
        });
      }
    },
    [currentUser]
  );

  const handleSaveToWorkspace = async (result: EcosystemExecutionResult) => {
    const mdLines = [
      `# ${result.sourceName} — ${result.objective}`,
      '',
      '## Resumo Executivo',
      result.summary,
      '',
      ...result.sections.flatMap((s) => [`## ${s.heading}`, s.content, '']),
      ...(result.conclusions.length > 0 ? ['## Conclusões', ...result.conclusions.map((c) => `- ${c}`), ''] : []),
      ...(result.recommendations.length > 0 ? ['## Recomendações', ...result.recommendations.map((r) => `- ${r}`), ''] : []),
      ...(result.sources.length > 0 ? ['## Fontes', ...result.sources.map((s) => `- [${s.title || s.url}](${s.url})`), ''] : []),
    ];
    const savedNote = await onSaveVaultNote({
      title: `${result.sourceName}: ${result.objective}`.slice(0, 120),
      folder: 'Projetos',
      content: mdLines.join('\n'),
      source: 'workspace',
    });
    if (result.projectId) {
      setProjects((prev) => {
        const next = prev.map((p) => {
          if (p.id !== result.projectId) return p;
          const updated: EcosystemProjectItem = {
            ...p,
            savedResearchCount: (p.savedResearchCount || 0) + 1,
            savedNoteIds: savedNote ? Array.from(new Set([savedNote.id, ...p.savedNoteIds])) : p.savedNoteIds,
            lastSummary: result.summary.slice(0, 320),
            updatedAtMs: Date.now(),
          };
          if (currentUser?.emailVerified) void upsertCloudProject(currentUser, updated).catch(() => {});
          return updated;
        });
        saveLocalProjects(next);
        return next;
      });
    }
    logActivity({ kind: 'project', title: 'Guardado no Workspace', detail: `${result.sourceName} · ${result.objective.slice(0, 120)}`, status: 'completed', projectId: result.projectId });
    notify('Resultado guardado nas Notas e no Workspace.');
  };

  const handleGenerateReportFromResult = (result: EcosystemExecutionResult) => {
    const rep = buildReportFromResult(result);
    saveReport(rep);
    logActivity({ kind: 'report', title: `Relatório criado: ${rep.title}`, detail: `Origem: ${result.sourceName}`, status: 'completed', projectId: rep.projectId });
    setSelectedReportId(rep.id);
    setSection('reports');
    notify('Relatório profissional criado e pronto para exportar.');
  };

  const handleGenerateAiReport = async (params: {
    title: string;
    objective: string;
    contextText: string;
    projectId?: string;
  }): Promise<EcosystemReportItem> => {
    const res = await apiFetch('/api/ecosystem/report/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: params.title,
        objective: params.objective,
        contextText: params.contextText || undefined,
        memoryContext: activeMemoryContext || undefined,
        projectId: params.projectId || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.report) throw new Error(data.error || 'Erro ao gerar relatório com IA.');
    saveReport(data.report);
    logActivity({ kind: 'report', title: `Relatório gerado: ${data.report.title}`, detail: data.report.objective.slice(0, 120), status: 'completed', projectId: data.report.projectId });
    notify('Relatório estruturado com sucesso.');
    return data.report;
  };

  const handleSaveToMemory = (result: EcosystemExecutionResult) => {
    const entry: AiMemoryEntry = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: result.sourceName,
      value: `${result.objective}: ${result.summary}`.slice(0, 480),
      category: 'research',
      active: true,
      updatedAtMs: Date.now(),
    };
    persistMemory({ ...memory, entries: [entry, ...memory.entries].slice(0, 50), updatedAtMs: Date.now() });
    logActivity({ kind: 'memory', title: `Memória guardada: ${entry.label}`, detail: entry.value.slice(0, 140), status: 'completed' });
    notify('Resumo guardado na AI Memory.');
  };

  const handleCreateProject = (input: { title: string; description: string; goal?: UserGoalId; tags: string[] }) => {
    const now = Date.now();
    const project: EcosystemProjectItem = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: input.title,
      description: input.description,
      goal: input.goal,
      status: 'active',
      tags: input.tags,
      savedNoteIds: [],
      savedReportIds: [],
      savedTaskIds: [],
      savedResearchCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
    setProjects((prev) => {
      const next = [project, ...prev];
      saveLocalProjects(next);
      return next;
    });
    if (currentUser?.emailVerified) void upsertCloudProject(currentUser, project).catch(() => {});
    logActivity({ kind: 'project', title: `Projeto criado: ${project.title}`, detail: project.description || 'Novo projeto no Workspace.', status: 'completed', projectId: project.id });
    notify(`Projeto "${project.title}" criado.`);
  };

  const handleSaveHubPlan = (plan: HubOrchestrationPlan) => {
    setHubPlans((prev) => {
      const next = [plan, ...prev.filter((p) => p.id !== plan.id)];
      saveLocalHubPlans(next);
      return next;
    });
    if (currentUser?.emailVerified) void upsertCloudHubPlan(currentUser, plan).catch(() => {});
  };

  const handleDeleteHubPlan = (planId: string) => {
    setHubPlans((prev) => {
      const next = prev.filter((p) => p.id !== planId);
      saveLocalHubPlans(next);
      return next;
    });
    if (currentUser?.emailVerified) void deleteCloudHubPlan(currentUser, planId).catch(() => {});
    notify('Plano eliminado.');
  };

  const handleSaveUnifiedHubProject = async (params: {
    plan: HubOrchestrationPlan;
    markdown: string;
    report: EcosystemReportItem;
  }) => {
    const now = Date.now();
    const note = await onSaveVaultNote({
      title: `AI Hub: ${params.plan.interpretedGoal}`.slice(0, 120),
      folder: 'Projetos',
      content: params.markdown,
      source: 'workspace',
    });
    const project: EcosystemProjectItem = {
      id: `proj_hub_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: params.plan.interpretedGoal.slice(0, 120),
      description: params.plan.problemSummary || params.plan.userObjective.slice(0, 300),
      status: params.plan.status === 'completed' ? 'completed' : 'active',
      tags: ['ai-hub', ...params.plan.selectedDepartments.slice(0, 4)],
      savedNoteIds: note ? [note.id] : [],
      savedReportIds: [params.report.id],
      savedTaskIds: [],
      savedResearchCount: params.plan.steps.filter((s) => s.result).length,
      lastSummary: params.plan.problemSummary.slice(0, 300),
      createdAtMs: now,
      updatedAtMs: now,
    };
    setProjects((prev) => {
      const next = [project, ...prev];
      saveLocalProjects(next);
      return next;
    });
    if (currentUser?.emailVerified) void upsertCloudProject(currentUser, project).catch(() => {});
    saveReport({ ...params.report, projectId: project.id });
    handleSaveHubPlan({
      ...params.plan,
      workspaceProjectId: project.id,
      workspaceNoteId: note?.id,
      workspaceReportId: params.report.id,
      updatedAtMs: now,
    });
    logActivity({ kind: 'project', title: `Projeto AI Hub: ${project.title}`, detail: `${params.plan.selectedDepartments.length} departamentos coordenados`, status: 'completed', projectId: project.id });
  };

  const pendingTasksCount = vaultTasks.filter((t) => !t.completed).length;
  const runningJobsCount = cloudJobs.filter((j) => j.status === 'running').length;
  const currentNavMeta = ALL_SUPERHUB_NAV_ITEMS.find((i) => i.id === section);

  const navigateTo = (id: SuperHubSectionId) => {
    setSection(id);
    setMobileDeptPickerOpen(false);
  };

  const renderSidebarList = () => (
    <div className="space-y-3">
      {filteredCategories.length === 0 ? (
        <div className="px-2 py-4 text-[12.5px] text-slate-500">Nenhum departamento encontrado.</div>
      ) : (
        filteredCategories.map((cat) => {
          const isCollapsed = !navQuery.trim() && Boolean(collapsedCats[cat.id]);
          return (
            <div key={cat.id} className="space-y-0.5">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                }
                className="w-full px-2 py-1.5 flex items-center justify-between text-[11.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 hover:text-slate-800 dark:hover:text-neutral-200 cursor-pointer"
              >
                <span className="truncate">{cat.label}</span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
              </button>
              {!isCollapsed &&
                cat.items.map((item) => {
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigateTo(item.id)}
                      className={`min-h-[38px] w-full flex items-center gap-2.5 px-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer text-left ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                          : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222222]'
                      }`}
                    >
                      <EcosystemIcon iconKey={item.iconKey} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div className="h-full flex flex-col md:flex-row bg-slate-50 dark:bg-[#171717] text-slate-900 dark:text-[#ececec] overflow-hidden relative">
      {/* Desktop Categorized Sidebar */}
      <nav
        aria-label="Departamentos da Super AI Platform"
        className="hidden md:flex md:flex-col w-60 shrink-0 border-r border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#141414] overflow-hidden"
      >
        <div className="p-3 border-b border-slate-100 dark:border-[#222222] space-y-2 shrink-0">
          <div className="px-1 text-[12px] font-semibold text-slate-500 dark:text-neutral-400">
            Super Hub · 20 Departamentos
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Pesquisar departamentos"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="Procurar departamento…"
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-[#2f2f2f] bg-slate-50 dark:bg-[#1a1a1a] pl-8 pr-2.5 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">{renderSidebarList()}</div>

        <div className="p-3 border-t border-slate-200 dark:border-[#262626] shrink-0">
          <button
            type="button"
            onClick={onCloseHub}
            className="min-h-[40px] w-full flex items-center gap-2 px-2.5 rounded-lg text-[13px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 cursor-pointer"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span className="truncate">Voltar ao Navegador</span>
          </button>
        </div>
      </nav>

      {/* Mobile Header Bar + Categorized Drawer Picker */}
      <div className="md:hidden shrink-0 border-b border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#141414] px-3 py-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileDeptPickerOpen((v) => !v)}
          className="min-h-[40px] flex-1 min-w-0 inline-flex items-center justify-between gap-2 px-3 rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#1a1a1a] text-[13.5px] font-semibold cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <EcosystemIcon iconKey={currentNavMeta?.iconKey || 'layoutDashboard'} className="w-4 h-4 shrink-0" />
            <span className="truncate">{currentNavMeta?.label || 'Super Hub'}</span>
          </span>
          <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${mobileDeptPickerOpen ? 'rotate-180' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => navigateTo('ai_hub')}
          className={`min-h-[40px] px-3 rounded-lg text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            section === 'ai_hub'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              : 'border border-slate-200 dark:border-[#343434]'
          }`}
        >
          AI Hub
        </button>
      </div>

      {mobileDeptPickerOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/50 flex flex-col">
          <div className="bg-white dark:bg-[#141414] max-h-[85vh] flex flex-col rounded-b-2xl border-b border-slate-200 dark:border-[#2f2f2f] overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-[#262626] flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={navQuery}
                  onChange={(e) => setNavQuery(e.target.value)}
                  placeholder="Procurar departamento…"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#1a1a1a] pl-9 pr-3 text-[13.5px]"
                />
              </div>
              <button
                type="button"
                aria-label="Fechar menu de departamentos"
                onClick={() => setMobileDeptPickerOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#343434] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">{renderSidebarList()}</div>
          </div>
          <button
            type="button"
            aria-label="Fechar sobreposição"
            className="flex-1 cursor-default"
            onClick={() => setMobileDeptPickerOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto min-w-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <Suspense
            fallback={
              <div className="py-16 flex items-center justify-center gap-2 text-[14px] text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />A carregar módulo…
              </div>
            }
          >
            {section === 'dashboard' && (
              <EcosystemDashboard
                agents={allAgents}
                tools={AI_TOOLS_CATALOG}
                workflows={workflows}
                projects={projects}
                reports={reports}
                pendingTasksCount={pendingTasksCount}
                runningJobsCount={runningJobsCount}
                notesCount={vaultNotes.length}
                memory={memory}
                activity={activity}
                onToggleGoal={handleToggleGoal}
                onNavigateSection={navigateTo}
                onOpenAgent={(id) => {
                  setSelectedAgentId(id);
                  setSection('agents');
                }}
                onOpenTool={(id) => {
                  setSelectedToolId(id);
                  setSection('tools');
                }}
                onOpenWorkflow={(id) => {
                  setSelectedWorkflowId(id);
                  setSection('workflows');
                }}
                onOpenBrowserChat={() => onCloseHub()}
              />
            )}

            {section === 'ai_hub' && (
              <MorphAiHubView
                plans={hubPlans}
                apiFetch={apiFetch}
                memoryContext={activeMemoryContext}
                isVoiceActive={isVoiceActive}
                onToggleVoice={onToggleVoice}
                onSavePlan={handleSaveHubPlan}
                onDeletePlan={handleDeleteHubPlan}
                onSaveUnifiedProject={handleSaveUnifiedHubProject}
                onOpenDepartment={navigateTo}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
                onNotify={notify}
              />
            )}

            {section === 'personal' && (
              <PersonalAssistantView
                apiFetch={apiFetch}
                items={agendaItems}
                memoryContext={activeMemoryContext}
                isVoiceActive={isVoiceActive}
                onToggleVoice={onToggleVoice}
                onSaveItem={(item) => {
                  setAgendaItems((prev) => {
                    const next = [item, ...prev.filter((x) => x.id !== item.id)];
                    saveLocalAgenda(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void upsertCloudAgendaItem(currentUser, item).catch(() => {});
                }}
                onDeleteItem={(id) => {
                  setAgendaItems((prev) => {
                    const next = prev.filter((x) => x.id !== id);
                    saveLocalAgenda(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void deleteCloudAgendaItem(currentUser, id).catch(() => {});
                }}
                onSendToVaultTasks={async (t, p) => {
                  await onSaveVaultTask({ title: t, priority: p });
                }}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
                onNotify={notify}
              />
            )}

            {section === 'creator' && (
              <CreatorStudioView
                apiFetch={apiFetch}
                assets={creatorAssets}
                onSaveAsset={(ast) => {
                  setCreatorAssets((prev) => {
                    const next = [ast, ...prev].slice(0, 24);
                    saveLocalCreatorAssets(next);
                    return next;
                  });
                }}
                onDeleteAsset={(id) => {
                  setCreatorAssets((prev) => {
                    const next = prev.filter((a) => a.id !== id);
                    saveLocalCreatorAssets(next);
                    return next;
                  });
                }}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
                onNotify={notify}
              />
            )}

            {section === 'documents' && (
              <DocumentStudioView
                apiFetch={apiFetch}
                memoryContext={activeMemoryContext}
                onSaveVaultNote={onSaveVaultNote}
                onSaveReport={saveReport}
                onNotify={notify}
              />
            )}

            {section === 'data_intelligence' && (
              <DataIntelligenceView
                apiFetch={apiFetch}
                sessions={dataSessions}
                onSaveSession={(session) => {
                  setDataSessions((prev) => {
                    const next = [session, ...prev.filter((s) => s.id !== session.id)];
                    saveLocalDataSessions(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void upsertCloudDataSession(currentUser, session).catch(() => {});
                }}
                onNotify={notify}
              />
            )}

            {section === 'finance' && (
              <FinanceOrganizerView
                apiFetch={apiFetch}
                entries={financeEntries}
                savingsGoal={savingsGoal}
                onUpdateSavingsGoal={(g) => {
                  setSavingsGoal(g);
                  saveLocalSavingsGoal(g);
                }}
                onAddEntry={(entry) => {
                  setFinanceEntries((prev) => {
                    const next = [entry, ...prev];
                    saveLocalFinance(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void upsertCloudFinanceEntry(currentUser, entry).catch(() => {});
                }}
                onDeleteEntry={(id) => {
                  setFinanceEntries((prev) => {
                    const next = prev.filter((e) => e.id !== id);
                    saveLocalFinance(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void deleteCloudFinanceEntry(currentUser, id).catch(() => {});
                  notify('Registo financeiro removido.');
                }}
                onNotify={notify}
              />
            )}

            {section === 'vision' && (
              <AiVisionView
                apiFetch={apiFetch}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
                onNotify={notify}
              />
            )}

            {section === 'translator' && (
              <AiTranslatorView
                apiFetch={apiFetch}
                onSaveVaultNote={onSaveVaultNote}
                onNotify={notify}
              />
            )}

            {section === 'meetings' && (
              <AiMeetingAssistantView
                apiFetch={apiFetch}
                meetings={meetings}
                onSaveMeeting={(m) => {
                  setMeetings((prev) => {
                    const next = [m, ...prev.filter((x) => x.id !== m.id)];
                    saveLocalMeetings(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void upsertCloudMeetingNote(currentUser, m).catch(() => {});
                }}
                onDeleteMeeting={(id) => {
                  setMeetings((prev) => {
                    const next = prev.filter((m) => m.id !== id);
                    saveLocalMeetings(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void deleteCloudMeetingNote(currentUser, id).catch(() => {});
                }}
                onSendTask={async (t) => {
                  await onSaveVaultTask({ title: t, priority: 'medium' });
                }}
                onSaveVaultNote={onSaveVaultNote}
                onNotify={notify}
              />
            )}

            {section === 'voice' && (
              <AiVoiceView
                isVoiceActive={isVoiceActive}
                onToggleVoice={onToggleVoice}
                onNotify={notify}
              />
            )}

            {(section === 'website_builder' || section === 'developer_studio') && (
              <StudioBridgeView
                mode={section}
                onOpenCodeStudio={onOpenCodeStudio}
              />
            )}

            {SPECIALIST_IDS.has(section) && (
              <DepartmentSpecialistView
                departmentId={section as SpecialistDepartmentId}
                apiFetch={apiFetch}
                memoryContext={activeMemoryContext}
                hasWorkspaceLiveToken={hasWorkspaceLiveToken}
                onConnectGoogleWorkspace={onConnectGoogleWorkspace}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
                onNotify={notify}
              />
            )}

            {/* Preserved Phase 1 Ecosystem Sections */}
            {section === 'agents' && (
              <EcosystemAgentsView
                agents={allAgents}
                selectedAgentId={selectedAgentId}
                onSelectAgent={setSelectedAgentId}
                projects={projects}
                memory={memory}
                onExecuteAgent={handleExecuteAgent}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
              />
            )}

            {section === 'tools' && (
              <EcosystemToolsView
                selectedToolId={selectedToolId}
                onSelectTool={setSelectedToolId}
                projects={projects}
                memory={memory}
                onExecuteTool={handleExecuteTool}
                onRunInBrowser={onRunInBrowser}
                onSaveToWorkspace={handleSaveToWorkspace}
                onGenerateReport={handleGenerateReportFromResult}
                onSaveToMemory={handleSaveToMemory}
              />
            )}

            {section === 'workspace' && (
              <EcosystemWorkspaceView
                projects={projects}
                notes={vaultNotes}
                tasks={vaultTasks}
                reports={reports}
                onCreateProject={handleCreateProject}
                onUpdateProjectStatus={(projectId, status) => {
                  setProjects((prev) => {
                    const next = prev.map((p) => {
                      if (p.id !== projectId) return p;
                      const updated = { ...p, status, updatedAtMs: Date.now() };
                      if (currentUser?.emailVerified) void upsertCloudProject(currentUser, updated).catch(() => {});
                      return updated;
                    });
                    saveLocalProjects(next);
                    return next;
                  });
                }}
                onDeleteProject={(projectId) => {
                  setProjects((prev) => {
                    const next = prev.filter((p) => p.id !== projectId);
                    saveLocalProjects(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void deleteCloudProject(currentUser, projectId).catch(() => {});
                  notify('Projeto eliminado.');
                }}
                onOpenVaultNote={onOpenVaultNote}
                onOpenReport={(reportId) => {
                  setSelectedReportId(reportId);
                  setSection('reports');
                }}
              />
            )}

            {section === 'tasks' && (
              <EcosystemTasksView
                vaultTasks={vaultTasks}
                cloudJobs={cloudJobs}
                scheduledTasks={scheduledTasks}
                onSaveVaultTask={onSaveVaultTask}
                onDeleteVaultTask={onDeleteVaultTask}
                onScheduleTask={onScheduleTask}
                onRunScheduledNow={onRunScheduledNow}
                onTogglePauseScheduled={onTogglePauseScheduled}
                onDeleteScheduled={onDeleteScheduled}
                onRunInBrowser={onRunInBrowser}
              />
            )}

            {section === 'reports' && (
              <EcosystemReportsView
                reports={reports}
                selectedReportId={selectedReportId}
                onSelectReport={setSelectedReportId}
                projects={projects}
                onGenerateAiReport={handleGenerateAiReport}
                onCreateManualReport={(rep) => {
                  saveReport(rep);
                  logActivity({ kind: 'report', title: `Relatório guardado: ${rep.title}`, detail: rep.objective.slice(0, 120), status: 'completed', projectId: rep.projectId });
                  notify('Rascunho de relatório guardado.');
                }}
                onDeleteReport={(reportId) => {
                  setReports((prev) => {
                    const next = prev.filter((r) => r.id !== reportId);
                    saveLocalReports(next);
                    return next;
                  });
                  if (selectedReportId === reportId) setSelectedReportId(null);
                  if (currentUser?.emailVerified) void deleteCloudReport(currentUser, reportId).catch(() => {});
                  notify('Relatório eliminado.');
                }}
                onNotify={notify}
              />
            )}

            {section === 'marketplace' && (
              <EcosystemMarketplaceView
                agents={allAgents}
                activeAgentIds={memory.activeAgentIds}
                onToggleActiveAgent={handleToggleActiveAgent}
                onOpenAgent={(id) => {
                  setSelectedAgentId(id);
                  setSection('agents');
                }}
                onOpenTool={(id) => {
                  setSelectedToolId(id);
                  setSection('tools');
                }}
                onCreateCustomAgent={handleCreateCustomAgent}
                onDeleteCustomAgent={handleDeleteCustomAgent}
              />
            )}

            {section === 'workflows' && (
              <EcosystemWorkflowsView
                workflows={workflows}
                agents={allAgents}
                selectedWorkflowId={selectedWorkflowId}
                onSelectWorkflow={setSelectedWorkflowId}
                onSaveWorkflow={(wf) => {
                  setWorkflows((prev) => {
                    const next = [wf, ...prev.filter((w) => w.id !== wf.id)];
                    saveLocalWorkflows(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void upsertCloudWorkflow(currentUser, wf).catch(() => {});
                  logActivity({ kind: 'workflow', title: `Workflow criado: ${wf.title}`, detail: `${wf.steps.length} etapas configuradas.`, status: 'completed' });
                  notify(`Workflow "${wf.title}" guardado.`);
                }}
                onDeleteWorkflow={(workflowId) => {
                  setWorkflows((prev) => {
                    const next = prev.filter((w) => w.id !== workflowId);
                    saveLocalWorkflows(next);
                    return next;
                  });
                  if (currentUser?.emailVerified) void deleteCloudWorkflow(currentUser, workflowId).catch(() => {});
                  notify('Workflow eliminado.');
                }}
                onExecuteStep={handleExecuteWorkflowStep}
                onRunInBrowser={onRunInBrowser}
                onSaveWorkflowReport={(params) => {
                  const now = Date.now();
                  const collected = params.stepResults
                    .filter((s) => s.result || s.note)
                    .map((s) => ({ heading: `Etapa ${s.step.order}: ${s.step.title}`, content: s.result ? s.result.summary : s.note || '' }));
                  const rep: EcosystemReportItem = {
                    id: `rep_${now}_${Math.random().toString(36).slice(2, 6)}`,
                    title: `${params.workflow.title} — ${params.initialInput}`.slice(0, 160),
                    objective: params.initialInput,
                    executiveSummary: collected.map((c) => c.content).join(' ').slice(0, 600) || params.workflow.description,
                    collectedInfo: collected,
                    comparisons: params.stepResults.flatMap((s) => s.result?.comparisons || []).slice(0, 10),
                    tables: params.stepResults.flatMap((s) => s.result?.tables || []).slice(0, 5),
                    sources: params.stepResults.flatMap((s) => s.result?.sources || []).slice(0, 25),
                    conclusions: params.stepResults.flatMap((s) => s.result?.conclusions || []).slice(0, 10),
                    recommendations: params.stepResults.flatMap((s) => s.result?.recommendations || []).slice(0, 10),
                    originKind: 'workflow',
                    originName: params.workflow.title,
                    createdAtMs: now,
                    updatedAtMs: now,
                  };
                  saveReport(rep);
                  setSelectedReportId(rep.id);
                  setSection('reports');
                  notify('Relatório do workflow criado.');
                }}
                onMarkWorkflowRun={(workflowId, summary) => {
                  setWorkflows((prev) => {
                    const next = prev.map((w) => {
                      if (w.id !== workflowId) return w;
                      const updated: EcosystemWorkflowItem = {
                        ...w,
                        runCount: (w.runCount || 0) + 1,
                        lastRunAtMs: Date.now(),
                        lastSummary: summary.slice(0, 800),
                        updatedAtMs: Date.now(),
                      };
                      if (currentUser?.emailVerified) void upsertCloudWorkflow(currentUser, updated).catch(() => {});
                      return updated;
                    });
                    saveLocalWorkflows(next);
                    return next;
                  });
                }}
              />
            )}

            {section === 'memory' && (
              <EcosystemMemoryView
                memory={memory}
                activity={activity}
                onToggleUseMemory={(enabled) => persistMemory({ ...memory, useMemoryInAgents: enabled, updatedAtMs: Date.now() })}
                onToggleGoal={handleToggleGoal}
                onAddEntry={(entry) => {
                  const created: AiMemoryEntry = { id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...entry, updatedAtMs: Date.now() };
                  persistMemory({ ...memory, entries: [created, ...memory.entries].slice(0, 50), updatedAtMs: Date.now() });
                  logActivity({ kind: 'memory', title: `Preferência guardada: ${created.label}`, detail: created.value.slice(0, 120), status: 'completed' });
                  notify('Preferência adicionada à memória.');
                }}
                onToggleEntryActive={(entryId) =>
                  persistMemory({
                    ...memory,
                    entries: memory.entries.map((e) => (e.id === entryId ? { ...e, active: !e.active, updatedAtMs: Date.now() } : e)),
                    updatedAtMs: Date.now(),
                  })
                }
                onDeleteEntry={(entryId) => {
                  persistMemory({ ...memory, entries: memory.entries.filter((e) => e.id !== entryId), updatedAtMs: Date.now() });
                  notify('Entrada removida da memória.');
                }}
                onOpenSettings={onOpenSettings}
              />
            )}
          </Suspense>
        </div>
      </main>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-medium shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
