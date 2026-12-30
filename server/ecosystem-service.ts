import { GoogleGenAI } from '@google/genai';
import {
  AI_TOOLS_CATALOG,
  NATIVE_AGENTS,
} from '../src/data/ecosystemCatalog';
import type {
  AgentManifest,
  EcosystemComparisonItem,
  EcosystemExecutionResult,
  EcosystemReportItem,
  EcosystemSource,
  EcosystemTable,
  ToolManifest,
} from '../src/types/ecosystem';
import { extractDomainSafe } from '../src/utils/ecosystemHelpers';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-helium';

let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

function safeExtractUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    // Block localhost / private hosts
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function extractSourcesFromInteraction(interaction: any, fallbackText: string): EcosystemSource[] {
  const map = new Map<string, EcosystemSource>();
  const add = (url: unknown, title?: unknown) => {
    const clean = safeExtractUrl(url);
    if (!clean) return;
    if (map.has(clean)) return;
    const domain = extractDomainSafe(clean);
    const label = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : domain || 'Fonte Web';
    map.set(clean, { url: clean, title: label, domain });
  };

  // Check outputs/steps/grounding metadata shapes defensively
  const candidates: any[] = [];
  if (Array.isArray(interaction?.steps)) candidates.push(...interaction.steps);
  if (Array.isArray(interaction?.outputs)) candidates.push(...interaction.outputs);

  for (const step of candidates) {
    const meta = step?.grounding_metadata || step?.groundingMetadata || step?.metadata;
    const chunks = meta?.grounding_chunks || meta?.groundingChunks || step?.sources || step?.results || [];
    if (Array.isArray(chunks)) {
      for (const ch of chunks) {
        add(ch?.web?.uri || ch?.url || ch?.uri, ch?.web?.title || ch?.title);
      }
    }
    if (Array.isArray(step?.content)) {
      for (const c of step.content) {
        const ann = c?.annotations || c?.citations || [];
        if (Array.isArray(ann)) {
          for (const a of ann) {
            add(a?.url || a?.uri || a?.source, a?.title);
          }
        }
      }
    }
  }

  // Fallback: extract real URLs explicitly written in text
  const urlRegex = /https?:\/\/[^\s)>\]]+/gi;
  let m: RegExpExecArray | null;
  while ((m = urlRegex.exec(fallbackText)) !== null && map.size < 20) {
    add(m[0].replace(/[.,;:]+$/, ''));
  }

  return Array.from(map.values()).slice(0, 20);
}

function parseJsonLoose(rawText: string): any | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {}
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {}
  }
  return null;
}

function normalizeTables(raw: any): EcosystemTable[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 6)
    .map((t) => {
      const columns = Array.isArray(t?.columns) ? t.columns.map((c: any) => String(c || '').slice(0, 80)).slice(0, 8) : [];
      const rows = Array.isArray(t?.rows)
        ? t.rows
            .slice(0, 25)
            .map((r: any) => (Array.isArray(r) ? r.slice(0, columns.length || 8).map((c: any) => String(c ?? '').slice(0, 260)) : []))
            .filter((r: string[]) => r.length > 0)
        : [];
      return {
        title: String(t?.title || 'Tabela comparativa').slice(0, 120),
        columns,
        rows,
      };
    })
    .filter((t) => t.columns.length > 0 && t.rows.length > 0);
}

function normalizeComparisons(raw: any): EcosystemComparisonItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 10)
    .map((c) => ({
      name: String(c?.name || 'Opção').slice(0, 100),
      highlights: Array.isArray(c?.highlights) ? c.highlights.slice(0, 5).map((x: any) => String(x || '').slice(0, 180)) : [],
      pros: Array.isArray(c?.pros) ? c.pros.slice(0, 6).map((x: any) => String(x || '').slice(0, 180)) : [],
      cons: Array.isArray(c?.cons) ? c.cons.slice(0, 6).map((x: any) => String(x || '').slice(0, 180)) : [],
      notes: typeof c?.notes === 'string' ? c.notes.slice(0, 400) : undefined,
    }))
    .filter((c) => c.name.length > 0);
}

function markdownFallbackToStructure(rawText: string, defaultHeading: string) {
  const sections: Array<{ heading: string; content: string }> = [];
  const blocks = String(rawText || '').split(/\n(?=##\s+)/);
  for (const b of blocks) {
    const trimmed = b.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^#{1,3}\s+([^\n]+)\n?([\s\S]*)$/);
    if (match) {
      sections.push({
        heading: match[1].replace(/[*#`]/g, '').trim().slice(0, 140),
        content: (match[2] || '').trim().slice(0, 6000),
      });
    } else {
      sections.push({ heading: defaultHeading, content: trimmed.slice(0, 6000) });
    }
  }
  const summary = (sections[0]?.content || rawText || '').replace(/[#*`]/g, '').slice(0, 600);
  return {
    summary,
    sections: sections.slice(0, 10),
  };
}

function buildStructuredJsonContract(): string {
  return `
Devolve a resposta ESTRITAMENTE num único objeto JSON válido (sem texto antes ou depois), com esta estrutura:
{
  "summary": "Resumo executivo claro e objetivo em português (2 a 4 frases).",
  "sections": [
    { "heading": "Título da secção", "content": "Conteúdo detalhado e prático em texto simples (sem código JSON)." }
  ],
  "tables": [
    { "title": "Nome da tabela", "columns": ["Coluna 1", "Coluna 2"], "rows": [["valor", "valor"]] }
  ],
  "comparisons": [
    { "name": "Nome da opção/concorrente", "highlights": ["destaque"], "pros": ["ponto forte"], "cons": ["limitação"], "notes": "nota curta" }
  ],
  "conclusions": ["Conclusão factual 1", "Conclusão factual 2"],
  "recommendations": ["Próximo passo prático 1", "Próximo passo prático 2"],
  "sources": [
    { "title": "Título da fonte", "url": "https://..." }
  ],
  "browserDirective": "Instrução objetiva de 1 frase caso o utilizador queira continuar esta tarefa diretamente no navegador autónomo."
}
Regras rigorosas:
- Responde sempre em português.
- Usa apenas factos verificáveis e URLs reais obtidas pela pesquisa (nunca inventes links ou preços falsos).
- Se não houver dados exatos para um campo, usa arrays vazios ou indica explicitamente como estimativa.
- Nunca peças palavras-passe, PINs, dados bancários ou cartões.`.trim();
}

async function callGroundedGemini(params: {
  systemInstruction: string;
  userPrompt: string;
  useSearch: boolean;
  useUrlContext: boolean;
}): Promise<{ rawText: string; sources: EcosystemSource[]; modelUsed: string }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('A chave da API Gemini não está configurada no servidor (GEMINI_API_KEY).') as any;
    err.statusCode = 503;
    throw err;
  }

  const tools: Array<{ type: 'google_search' | 'url_context' }> = [];
  if (params.useSearch) tools.push({ type: 'google_search' });
  if (params.useUrlContext) tools.push({ type: 'url_context' });

  const modelsToTry = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          store: false,
          system_instruction: params.systemInstruction,
          input: params.userPrompt,
          ...(tools.length > 0 ? { tools } : {}),
        } as any),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tempo limite excedido ao consultar a IA (45s).')), 45_000)
        ),
      ]);

      const rawText = String((interaction as any)?.output_text || '').trim();
      if (!rawText) {
        throw new Error('A IA não devolveu conteúdo para este pedido.');
      }
      const sources = extractSourcesFromInteraction(interaction, rawText);
      return { rawText, sources, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || '').toLowerCase();
      // Retry fallback without url_context if tool combo is rejected
      if (tools.length > 1 && (msg.includes('tool') || msg.includes('unsupported') || msg.includes('invalid'))) {
        try {
          const interaction = await ai.interactions.create({
            model,
            store: false,
            system_instruction: params.systemInstruction,
            input: params.userPrompt,
            tools: [{ type: 'google_search' }],
          } as any);
          const rawText = String((interaction as any)?.output_text || '').trim();
          if (rawText) {
            return { rawText, sources: extractSourcesFromInteraction(interaction, rawText), modelUsed: model };
          }
        } catch (retryErr: any) {
          lastError = retryErr;
        }
      }
    }
  }

  const msg = String(lastError?.message || 'Erro ao executar pedido na IA.');
  const status = /quota|rate|429/i.test(msg) ? 429 : 502;
  const wrapped = new Error(msg) as any;
  wrapped.statusCode = status;
  throw wrapped;
}

function hydrateResult(params: {
  kind: EcosystemExecutionResult['kind'];
  sourceId: string;
  sourceName: string;
  objective: string;
  rawText: string;
  groundingSources: EcosystemSource[];
  browserDirectiveFallback: string;
  modelUsed: string;
  usedMemory: boolean;
  projectId?: string;
}): EcosystemExecutionResult {
  const parsed = parseJsonLoose(params.rawText);
  const now = Date.now();
  const id = `exec_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const sourceMap = new Map<string, EcosystemSource>();
  for (const s of params.groundingSources) {
    sourceMap.set(s.url, s);
  }
  if (parsed && Array.isArray(parsed.sources)) {
    for (const s of parsed.sources) {
      const clean = safeExtractUrl(s?.url || s?.uri);
      if (clean && !sourceMap.has(clean)) {
        sourceMap.set(clean, {
          url: clean,
          title: String(s?.title || extractDomainSafe(clean) || 'Fonte').slice(0, 140),
          domain: extractDomainSafe(clean),
        });
      }
    }
  }
  const mergedSources = Array.from(sourceMap.values()).slice(0, 24);

  if (parsed && typeof parsed === 'object') {
    const sections = Array.isArray(parsed.sections)
      ? parsed.sections
          .slice(0, 12)
          .map((sec: any) => ({
            heading: String(sec?.heading || 'Análise').slice(0, 160),
            content: String(sec?.content || '').slice(0, 8000),
          }))
          .filter((sec: { heading: string; content: string }) => sec.content.trim().length > 0)
      : [];

    const summary = String(parsed.summary || sections[0]?.content || params.rawText).slice(0, 3000);
    return {
      id,
      kind: params.kind,
      sourceId: params.sourceId,
      sourceName: params.sourceName,
      objective: params.objective,
      summary,
      sections: sections.length > 0 ? sections : [{ heading: 'Análise', content: params.rawText.slice(0, 8000) }],
      tables: normalizeTables(parsed.tables),
      comparisons: normalizeComparisons(parsed.comparisons),
      sources: mergedSources,
      conclusions: Array.isArray(parsed.conclusions)
        ? parsed.conclusions.slice(0, 10).map((c: any) => String(c || '').slice(0, 400)).filter(Boolean)
        : [],
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations.slice(0, 10).map((r: any) => String(r || '').slice(0, 400)).filter(Boolean)
        : [],
      browserDirective: String(parsed.browserDirective || params.browserDirectiveFallback).slice(0, 500),
      createdAtMs: now,
      usedMemory: params.usedMemory,
      projectId: params.projectId,
      modelUsed: params.modelUsed,
    };
  }

  const fallback = markdownFallbackToStructure(params.rawText, 'Resultado');
  return {
    id,
    kind: params.kind,
    sourceId: params.sourceId,
    sourceName: params.sourceName,
    objective: params.objective,
    summary: fallback.summary,
    sections: fallback.sections,
    tables: [],
    comparisons: [],
    sources: mergedSources,
    conclusions: [],
    recommendations: [],
    browserDirective: params.browserDirectiveFallback,
    createdAtMs: now,
    usedMemory: params.usedMemory,
    projectId: params.projectId,
    modelUsed: params.modelUsed,
  };
}

export async function runEcosystemAgent(body: {
  agentId: string;
  customAgent?: Partial<AgentManifest>;
  prompt: string;
  fields?: Record<string, string>;
  memoryContext?: string;
  projectId?: string;
}): Promise<EcosystemExecutionResult> {
  const prompt = String(body.prompt || '').trim();
  if (prompt.length < 3) {
    const err = new Error('Escreva um pedido claro com pelo menos 3 caracteres.') as any;
    err.statusCode = 400;
    throw err;
  }

  const nativeAgent = NATIVE_AGENTS.find((a) => a.id === body.agentId);
  const agentName = nativeAgent?.name || String(body.customAgent?.name || 'Agente Personalizado').slice(0, 80);
  const sysBase =
    nativeAgent?.systemInstruction ||
    String(body.customAgent?.systemInstruction || 'És um agente especializado do Morph Browser AI. Responde em português claro com dados verificáveis.').slice(0, 2000);

  const fieldsSummary = body.fields
    ? Object.entries(body.fields)
        .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
        .map(([k, v]) => `- ${k}: ${v.trim().slice(0, 1200)}`)
        .join('\n')
    : '';

  const hasUrl = /https?:\/\//i.test(prompt) || /https?:\/\//i.test(fieldsSummary);
  const memoryBlock = body.memoryContext ? `\n\nContexto autorizado da memória do utilizador:\n${body.memoryContext.slice(0, 3500)}` : '';
  const systemInstruction = `${sysBase}\n\n${buildStructuredJsonContract()}`;
  const userPrompt = `Pedido do utilizador:\n${prompt.slice(0, 4000)}${fieldsSummary ? `\n\nDetalhes preenchidos:\n${fieldsSummary}` : ''}${memoryBlock}`;

  const { rawText, sources, modelUsed } = await callGroundedGemini({
    systemInstruction,
    userPrompt,
    useSearch: true,
    useUrlContext: hasUrl,
  });

  return hydrateResult({
    kind: 'agent',
    sourceId: body.agentId,
    sourceName: agentName,
    objective: prompt.slice(0, 400),
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: prompt.slice(0, 350),
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
    projectId: body.projectId,
  });
}

export async function runEcosystemTool(body: {
  toolId: string;
  fields: Record<string, string>;
  memoryContext?: string;
  projectId?: string;
}): Promise<EcosystemExecutionResult> {
  const tool: ToolManifest | undefined = AI_TOOLS_CATALOG.find((t) => t.id === body.toolId);
  if (!tool) {
    const err = new Error('Ferramenta não encontrada no catálogo.') as any;
    err.statusCode = 404;
    throw err;
  }

  const safeFields: Record<string, string> = {};
  for (const field of tool.inputFields) {
    const val = String(body.fields?.[field.key] || '').trim();
    if (field.required && !val) {
      const err = new Error(`O campo "${field.label}" é obrigatório.`) as any;
      err.statusCode = 400;
      throw err;
    }
    if (val) safeFields[field.key] = val.slice(0, 5000);
  }

  const fieldText = tool.inputFields
    .filter((f) => safeFields[f.key])
    .map((f) => `- ${f.label}: ${safeFields[f.key]}`)
    .join('\n');

  const hasUrl = Boolean(tool.useUrlContext) && /https?:\/\//i.test(fieldText);
  const browserDirective = tool.browserPromptTemplate
    .replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => safeFields[k] || '')
    .trim()
    .slice(0, 450);

  const memoryBlock = body.memoryContext ? `\n\nContexto autorizado da memória do utilizador:\n${body.memoryContext.slice(0, 3000)}` : '';
  const systemInstruction = `És a ferramenta profissional "${tool.name}" do Morph Browser AI.\nDescrição: ${tool.description}\nFormato esperado: ${tool.outputFormatHint}\n\n${buildStructuredJsonContract()}`;
  const userPrompt = `Executa a ferramenta "${tool.name}" com os seguintes dados:\n${fieldText}${memoryBlock}`;

  // Pure text assistants (Document/Email/Web Form) only need search if user pasted URLs
  const needsSearch = !['document_assistant', 'email_assistant', 'web_form_assistant'].includes(tool.id) || hasUrl;

  const { rawText, sources, modelUsed } = await callGroundedGemini({
    systemInstruction,
    userPrompt,
    useSearch: needsSearch,
    useUrlContext: hasUrl,
  });

  const firstVal = Object.values(safeFields)[0] || tool.name;
  return hydrateResult({
    kind: 'tool',
    sourceId: tool.id,
    sourceName: tool.name,
    objective: `${tool.name}: ${firstVal}`.slice(0, 300),
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: browserDirective || `Pesquisar sobre ${firstVal}`,
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
    projectId: body.projectId,
  });
}

export async function runEcosystemWorkflowStep(body: {
  stepTitle: string;
  stepKind: 'agent' | 'tool' | 'browser';
  targetId: string;
  chainedPrompt: string;
  memoryContext?: string;
}): Promise<EcosystemExecutionResult> {
  const prompt = String(body.chainedPrompt || '').trim();
  if (!prompt) {
    const err = new Error('Instrução do passo em falta.') as any;
    err.statusCode = 400;
    throw err;
  }

  const agent = body.stepKind === 'agent' ? NATIVE_AGENTS.find((a) => a.id === body.targetId) : undefined;
  const tool = body.stepKind === 'tool' ? AI_TOOLS_CATALOG.find((t) => t.id === body.targetId) : undefined;
  const label = agent?.name || tool?.name || body.stepTitle || 'Etapa de Workflow';
  const baseSys = agent?.systemInstruction || tool?.description || 'Executa a etapa do workflow em português com precisão e fontes reais.';

  const memoryBlock = body.memoryContext ? `\n\nMemória autorizada:\n${body.memoryContext.slice(0, 2500)}` : '';
  const { rawText, sources, modelUsed } = await callGroundedGemini({
    systemInstruction: `${baseSys}\n\n${buildStructuredJsonContract()}`,
    userPrompt: `${prompt.slice(0, 7000)}${memoryBlock}`,
    useSearch: true,
    useUrlContext: /https?:\/\//i.test(prompt),
  });

  return hydrateResult({
    kind: 'workflow_step',
    sourceId: body.targetId,
    sourceName: label,
    objective: body.stepTitle || label,
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: prompt.slice(0, 350),
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
  });
}

export async function generateEcosystemReport(body: {
  title?: string;
  objective: string;
  contextText?: string;
  memoryContext?: string;
  projectId?: string;
}): Promise<EcosystemReportItem> {
  const objective = String(body.objective || '').trim();
  if (objective.length < 5) {
    const err = new Error('Indique o objetivo da pesquisa para gerar o relatório.') as any;
    err.statusCode = 400;
    throw err;
  }

  const systemInstruction = `És o gerador de relatórios profissionais do Morph Browser AI. Produz relatórios rigorosos prontos para exportação em PDF, DOCX e CSV, com dados reais, fontes verificáveis, comparações e pelo menos uma tabela estruturada quando aplicável.\n\n${buildStructuredJsonContract()}`;
  const userPrompt = `Produz um relatório profissional completo.\nTítulo sugerido: ${String(body.title || objective).slice(0, 160)}\nObjetivo da pesquisa: ${objective.slice(0, 1200)}${body.contextText ? `\n\nNotas/contexto adicional fornecido pelo utilizador:\n${body.contextText.slice(0, 6000)}` : ''}${body.memoryContext ? `\n\nContexto autorizado da memória:\n${body.memoryContext.slice(0, 2500)}` : ''}`;

  const { rawText, sources, modelUsed } = await callGroundedGemini({
    systemInstruction,
    userPrompt,
    useSearch: true,
    useUrlContext: /https?:\/\//i.test(objective + ' ' + (body.contextText || '')),
  });

  const hydrated = hydrateResult({
    kind: 'agent',
    sourceId: 'research',
    sourceName: `Gerador de Relatórios (${modelUsed})`,
    objective,
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: objective.slice(0, 350),
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
    projectId: body.projectId,
  });

  const now = Date.now();
  return {
    id: `rep_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(body.title || objective).slice(0, 180),
    objective: objective.slice(0, 1200),
    executiveSummary: hydrated.summary,
    collectedInfo: hydrated.sections,
    comparisons: hydrated.comparisons,
    tables: hydrated.tables,
    sources: hydrated.sources,
    conclusions: hydrated.conclusions,
    recommendations: hydrated.recommendations,
    originKind: 'manual',
    originName: 'Gerador de Relatórios IA',
    projectId: body.projectId,
    createdAtMs: now,
    updatedAtMs: now,
  };
}
