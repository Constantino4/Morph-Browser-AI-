import type {
  AgentManifest,
  AiMemoryProfile,
  EcosystemExecutionResult,
  EcosystemReportItem,
  GoalDefinition,
  ToolManifest,
  UserGoalId,
  WorkflowStepDef,
} from '../types/ecosystem';

export function sanitizeExportFilename(raw: string, ext: string): string {
  const base = String(raw || 'relatorio-morph')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'relatorio-morph';
  const cleanExt = ext.replace(/^\.+/, '').toLowerCase();
  return `${base}.${cleanExt}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeReportToCsv(report: EcosystemReportItem): string {
  const lines: string[] = [];
  const pushRow = (cells: unknown[]) => lines.push(cells.map(escapeCsvCell).join(','));

  pushRow(['Secao', 'Item', 'Detalhe', 'Extra']);
  pushRow(['Metadados', 'Titulo', report.title, '']);
  pushRow(['Metadados', 'Objetivo', report.objective, '']);
  pushRow(['Metadados', 'Resumo Executivo', report.executiveSummary, '']);
  if (report.originName) {
    pushRow(['Metadados', 'Origem', report.originName, report.originKind || 'manual']);
  }

  for (const sec of report.collectedInfo) {
    pushRow(['Informacao Recolhida', sec.heading, sec.content, '']);
  }

  for (const comp of report.comparisons) {
    pushRow([
      'Comparacao',
      comp.name,
      `Pros: ${comp.pros.join('; ')} | Contras: ${comp.cons.join('; ')}`,
      comp.notes || comp.highlights.join('; '),
    ]);
  }

  for (const tbl of report.tables) {
    lines.push('');
    pushRow(['Tabela', tbl.title, '', '']);
    pushRow(tbl.columns);
    for (const row of tbl.rows) {
      pushRow(row);
    }
  }

  if (report.sources.length > 0) {
    lines.push('');
    pushRow(['Fonte', 'Titulo', 'URL', 'Dominio']);
    for (const s of report.sources) {
      pushRow(['Fonte', s.title, s.url, s.domain || extractDomainSafe(s.url)]);
    }
  }

  if (report.conclusions.length > 0) {
    lines.push('');
    for (const c of report.conclusions) {
      pushRow(['Conclusao', c, '', '']);
    }
  }

  if (report.recommendations.length > 0) {
    for (const r of report.recommendations) {
      pushRow(['Recomendacao', r, '', '']);
    }
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function extractDomainSafe(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function buildReportFromResult(
  result: EcosystemExecutionResult,
  customTitle?: string,
  projectId?: string
): EcosystemReportItem {
  const now = Date.now();
  return {
    id: `rep_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: (customTitle || `${result.sourceName} — ${result.objective}`).slice(0, 180),
    objective: result.objective.slice(0, 1200),
    executiveSummary: result.summary.slice(0, 4000),
    collectedInfo: result.sections.slice(0, 12).map((s) => ({
      heading: s.heading.slice(0, 180),
      content: s.content.slice(0, 8000),
    })),
    comparisons: result.comparisons.slice(0, 12),
    tables: result.tables.slice(0, 6),
    sources: result.sources.slice(0, 30),
    conclusions: result.conclusions.slice(0, 12),
    recommendations: result.recommendations.slice(0, 12),
    originKind: result.kind === 'workflow_step' ? 'workflow' : result.kind,
    originName: result.sourceName,
    projectId: projectId || result.projectId,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function computeRecommendationsForGoals(
  selectedGoals: UserGoalId[],
  goals: GoalDefinition[],
  agents: AgentManifest[],
  tools: ToolManifest[]
): {
  agents: AgentManifest[];
  tools: ToolManifest[];
  workflowIds: string[];
} {
  if (!selectedGoals.length) {
    return {
      agents: agents.slice(0, 4),
      tools: tools.slice(0, 6),
      workflowIds: ['wf_suppliers', 'wf_competitors', 'wf_content'],
    };
  }

  const agentScore = new Map<string, number>();
  const toolScore = new Map<string, number>();
  const workflowSet = new Set<string>();

  for (const goalId of selectedGoals) {
    const def = goals.find((g) => g.id === goalId);
    if (!def) continue;
    def.recommendedAgentIds.forEach((id, i) => {
      agentScore.set(id, (agentScore.get(id) || 0) + (10 - i));
    });
    def.recommendedToolIds.forEach((id, i) => {
      toolScore.set(id, (toolScore.get(id) || 0) + (10 - i));
    });
    def.recommendedWorkflowIds.forEach((id) => workflowSet.add(id));
  }

  const rankedAgents = [...agents]
    .filter((a) => agentScore.has(a.id))
    .sort((a, b) => (agentScore.get(b.id) || 0) - (agentScore.get(a.id) || 0))
    .slice(0, 4);

  const rankedTools = [...tools]
    .filter((t) => toolScore.has(t.id))
    .sort((a, b) => (toolScore.get(b.id) || 0) - (toolScore.get(a.id) || 0))
    .slice(0, 6);

  return {
    agents: rankedAgents.length ? rankedAgents : agents.slice(0, 4),
    tools: rankedTools.length ? rankedTools : tools.slice(0, 6),
    workflowIds: Array.from(workflowSet).slice(0, 4),
  };
}

export function formatActiveMemoryContext(
  memory: AiMemoryProfile,
  goals: GoalDefinition[]
): string {
  if (!memory.useMemoryInAgents) return '';
  const parts: string[] = [];

  if (memory.selectedGoals.length > 0) {
    const labels = memory.selectedGoals
      .map((gid) => goals.find((g) => g.id === gid)?.label)
      .filter(Boolean);
    if (labels.length > 0) {
      parts.push(`Objetivos do utilizador: ${labels.join('; ')}.`);
    }
  }

  const activeEntries = memory.entries.filter((e) => e.active && e.value.trim());
  if (activeEntries.length > 0) {
    parts.push(
      'Preferências e contexto autorizados pelo utilizador:\n' +
        activeEntries
          .slice(0, 15)
          .map((e) => `- ${e.label}: ${e.value.slice(0, 280)}`)
          .join('\n')
    );
  }

  return parts.join('\n\n').slice(0, 3500);
}

export function chainWorkflowStepPrompt(
  step: WorkflowStepDef,
  initialInput: string,
  previousOutputs: Array<{ title: string; summary: string }>
): string {
  const parts: string[] = [`Objetivo principal: ${initialInput.trim()}`];
  parts.push(`Passo atual (${step.order}): ${step.title}\nInstrução: ${step.instruction}`);
  if (previousOutputs.length > 0) {
    const recent = previousOutputs
      .slice(-3)
      .map((p, idx) => `[Etapa anterior ${idx + 1}: ${p.title}]\n${p.summary.slice(0, 1200)}`)
      .join('\n\n');
    parts.push(`Contexto obtido nas etapas anteriores:\n${recent}`);
  }
  return parts.join('\n\n');
}

export function validateCustomAgentManifestInput(input: {
  name: string;
  category: string;
  objective: string;
  systemInstruction: string;
}): { valid: boolean; error?: string } {
  const name = input.name.trim();
  const objective = input.objective.trim();
  const instruction = input.systemInstruction.trim();
  if (name.length < 3 || name.length > 80) {
    return { valid: false, error: 'O nome do agente deve ter entre 3 e 80 caracteres.' };
  }
  if (objective.length < 8 || objective.length > 400) {
    return { valid: false, error: 'O objetivo deve ter entre 8 e 400 caracteres.' };
  }
  if (instruction.length < 15 || instruction.length > 2000) {
    return { valid: false, error: 'As instruções especializadas devem ter entre 15 e 2000 caracteres.' };
  }
  const validCategories = [
    'business',
    'marketing',
    'education',
    'technology',
    'productivity',
    'ecommerce',
    'social',
    'research',
  ];
  if (!validCategories.includes(input.category)) {
    return { valid: false, error: 'Selecione uma categoria válida.' };
  }
  return { valid: true };
}

export function formatRelativeDatePt(timestampMs: number): string {
  if (!timestampMs) return '—';
  const diff = Date.now() - timestampMs;
  if (diff < 60_000) return 'Agora mesmo';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Há ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Há ${days}d`;
  try {
    return new Date(timestampMs).toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return '—';
  }
}
