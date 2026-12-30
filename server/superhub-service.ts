import { GoogleGenAI } from '@google/genai';
import type {
  EcosystemComparisonItem,
  EcosystemExecutionResult,
  EcosystemSource,
  EcosystemTable,
} from '../src/types/ecosystem';
import type {
  HubOrchestrationPlan,
  HubPlanStep,
  MediaCapabilitiesStatus,
  SuperHubSectionId,
} from '../src/types/superhub';
import { DEPARTMENT_SPECS, DOCUMENT_TEMPLATES } from '../src/data/superhubCatalog';
import { extractDomainSafe } from '../src/utils/ecosystemHelpers';
import { isValidDepartmentId, sanitizeMediaPrompt, validateHubObjective } from '../src/utils/superhubHelpers';

const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-helium';
const IMAGE_MODEL_FAST = 'gemini-3.1-flash-lite-image';
const IMAGE_MODEL_PRO = 'gemini-nano-banana-3';
const VIDEO_MODEL = 'gemini-omni-1.2-flash';
const MUSIC_MODEL = 'lyria-4';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

let cachedFreeAi: GoogleGenAI | null = null;
let cachedMediaBetaAi: GoogleGenAI | null = null;
let cachedAudioBetaAi: GoogleGenAI | null = null;
let cachedKeyFingerprint = '';

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function resetIfKeyChanged(apiKey: string): void {
  if (apiKey !== cachedKeyFingerprint) {
    cachedFreeAi = null;
    cachedMediaBetaAi = null;
    cachedAudioBetaAi = null;
    cachedKeyFingerprint = apiKey;
  }
}

function getFreeAi(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('A chave da API Gemini (GEMINI_API_KEY) não está configurada no servidor.') as any;
    err.statusCode = 503;
    throw err;
  }
  resetIfKeyChanged(apiKey);
  if (!cachedFreeAi) {
    cachedFreeAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedFreeAi;
}

function getMediaBetaAi(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('A chave da API Gemini (GEMINI_API_KEY) não está configurada.') as any;
    err.statusCode = 503;
    throw err;
  }
  resetIfKeyChanged(apiKey);
  if (!cachedMediaBetaAi) {
    cachedMediaBetaAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 300_000, headers: { 'User-Agent': 'aistudio-build' } },
    } as any);
  }
  return cachedMediaBetaAi;
}

function getAudioBetaAi(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('A chave da API Gemini (GEMINI_API_KEY) não está configurada.') as any;
    err.statusCode = 503;
    throw err;
  }
  resetIfKeyChanged(apiKey);
  if (!cachedAudioBetaAi) {
    cachedAudioBetaAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 90_000, headers: { 'User-Agent': 'aistudio-build' } },
    } as any);
  }
  return cachedAudioBetaAi;
}

function safeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function extractSources(interaction: any, fallbackText: string): EcosystemSource[] {
  const map = new Map<string, EcosystemSource>();
  const add = (url: unknown, title?: unknown) => {
    const clean = safeUrl(url);
    if (!clean || map.has(clean)) return;
    const domain = extractDomainSafe(clean);
    const label = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : domain || 'Fonte';
    map.set(clean, { url: clean, title: label, domain });
  };
  const blocks: any[] = [];
  if (Array.isArray(interaction?.steps)) blocks.push(...interaction.steps);
  if (Array.isArray(interaction?.outputs)) blocks.push(...interaction.outputs);
  for (const b of blocks) {
    const meta = b?.grounding_metadata || b?.groundingMetadata || b?.metadata;
    const chunks = meta?.grounding_chunks || meta?.groundingChunks || b?.sources || b?.results || [];
    if (Array.isArray(chunks)) {
      for (const ch of chunks) add(ch?.web?.uri || ch?.url || ch?.uri, ch?.web?.title || ch?.title);
    }
    if (Array.isArray(b?.content)) {
      for (const c of b.content) {
        const ann = c?.annotations || c?.citations || [];
        if (Array.isArray(ann)) {
          for (const a of ann) add(a?.url || a?.uri || a?.source, a?.title);
        }
      }
    }
  }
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
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      return JSON.parse(trimmed.slice(first, last + 1));
    } catch {}
  }
  return null;
}

function normalizeTables(raw: any): EcosystemTable[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 6)
    .map((t) => {
      const columns = Array.isArray(t?.columns)
        ? t.columns.map((c: any) => String(c || '').slice(0, 80)).slice(0, 8)
        : [];
      const rows = Array.isArray(t?.rows)
        ? t.rows
            .slice(0, 30)
            .map((r: any) =>
              Array.isArray(r)
                ? r.slice(0, columns.length || 8).map((c: any) => String(c ?? '').slice(0, 260))
                : []
            )
            .filter((r: string[]) => r.length > 0)
        : [];
      return { title: String(t?.title || 'Tabela').slice(0, 120), columns, rows };
    })
    .filter((t) => t.columns.length > 0 && t.rows.length > 0);
}

function normalizeComparisons(raw: any): EcosystemComparisonItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 10)
    .map((c) => ({
      name: String(c?.name || 'Opção').slice(0, 120),
      highlights: Array.isArray(c?.highlights) ? c.highlights.slice(0, 5).map((x: any) => String(x || '').slice(0, 180)) : [],
      pros: Array.isArray(c?.pros) ? c.pros.slice(0, 6).map((x: any) => String(x || '').slice(0, 180)) : [],
      cons: Array.isArray(c?.cons) ? c.cons.slice(0, 6).map((x: any) => String(x || '').slice(0, 180)) : [],
      notes: typeof c?.notes === 'string' ? c.notes.slice(0, 400) : undefined,
    }))
    .filter((c) => c.name.length > 0);
}

function buildResultContract(): string {
  return `Devolve ESTRITAMENTE um único objeto JSON válido em português (sem texto fora do JSON):
{
  "summary": "Resumo executivo objetivo (2 a 4 frases).",
  "sections": [{ "heading": "Título", "content": "Texto claro, útil e estruturado." }],
  "tables": [{ "title": "Título da tabela", "columns": ["Col 1", "Col 2"], "rows": [["v1", "v2"]] }],
  "comparisons": [{ "name": "Opção", "highlights": ["..."], "pros": ["..."], "cons": ["..."], "notes": "..." }],
  "conclusions": ["Conclusão factual"],
  "recommendations": ["Próximo passo acionável"],
  "sources": [{ "title": "Fonte", "url": "https://..." }],
  "browserDirective": "Instrução de 1 frase caso o utilizador queira continuar no navegador autónomo."
}
Regras:
- Nunca inventes links, preços exatos, leis fictícias ou diagnósticos médicos.
- Usa apenas URLs reais devolvidas pela pesquisa web.
- Nunca solicites palavras-passe, PINs, dados bancários ou cartões.`;
}

async function runTextInteraction(params: {
  systemInstruction: string;
  input: any;
  useSearch?: boolean;
  useUrlContext?: boolean;
  timeoutMs?: number;
}): Promise<{ rawText: string; sources: EcosystemSource[]; modelUsed: string }> {
  const ai = getFreeAi();
  const tools: Array<{ type: 'google_search' | 'url_context' }> = [];
  if (params.useSearch) tools.push({ type: 'google_search' });
  if (params.useUrlContext) tools.push({ type: 'url_context' });
  const timeoutMs = params.timeoutMs || 50_000;
  let lastErr: any = null;

  for (const model of [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL]) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          store: false,
          system_instruction: params.systemInstruction,
          input: params.input,
          ...(tools.length > 0 ? { tools } : {}),
        } as any),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tempo limite excedido ao consultar a IA.')), timeoutMs)
        ),
      ]);
      const rawText = String((interaction as any)?.output_text || '').trim();
      if (!rawText) throw new Error('A IA não devolveu conteúdo.');
      return { rawText, sources: extractSources(interaction, rawText), modelUsed: model };
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      if (tools.length > 1 && (msg.includes('tool') || msg.includes('unsupported') || msg.includes('invalid'))) {
        try {
          const interaction = await ai.interactions.create({
            model,
            store: false,
            system_instruction: params.systemInstruction,
            input: params.input,
            tools: [{ type: 'google_search' }],
          } as any);
          const rawText = String((interaction as any)?.output_text || '').trim();
          if (rawText) {
            return { rawText, sources: extractSources(interaction, rawText), modelUsed: model };
          }
        } catch (retryErr: any) {
          lastErr = retryErr;
        }
      }
    }
  }

  const msg = String(lastErr?.message || 'Erro ao comunicar com o Gemini.');
  const err = new Error(msg) as any;
  err.statusCode = /quota|rate|429/i.test(msg) ? 429 : 502;
  throw err;
}

function hydrateExecutionResult(params: {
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
  const id = `hubexec_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const sourceMap = new Map<string, EcosystemSource>();
  for (const s of params.groundingSources) sourceMap.set(s.url, s);
  if (parsed && Array.isArray(parsed.sources)) {
    for (const s of parsed.sources) {
      const clean = safeUrl(s?.url || s?.uri);
      if (clean && !sourceMap.has(clean)) {
        sourceMap.set(clean, {
          url: clean,
          title: String(s?.title || extractDomainSafe(clean) || 'Fonte').slice(0, 140),
          domain: extractDomainSafe(clean),
        });
      }
    }
  }

  if (parsed && typeof parsed === 'object') {
    const sections = Array.isArray(parsed.sections)
      ? parsed.sections
          .slice(0, 14)
          .map((s: any) => ({
            heading: String(s?.heading || 'Análise').slice(0, 160),
            content: String(s?.content || '').slice(0, 10000),
          }))
          .filter((s: { heading: string; content: string }) => s.content.trim().length > 0)
      : [];
    return {
      id,
      kind: 'agent',
      sourceId: params.sourceId,
      sourceName: params.sourceName,
      objective: params.objective,
      summary: String(parsed.summary || sections[0]?.content || params.rawText).slice(0, 3000),
      sections: sections.length > 0 ? sections : [{ heading: 'Resultado', content: params.rawText.slice(0, 10000) }],
      tables: normalizeTables(parsed.tables),
      comparisons: normalizeComparisons(parsed.comparisons),
      sources: Array.from(sourceMap.values()).slice(0, 24),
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

  return {
    id,
    kind: 'agent',
    sourceId: params.sourceId,
    sourceName: params.sourceName,
    objective: params.objective,
    summary: params.rawText.replace(/[#*`]/g, '').slice(0, 600),
    sections: [{ heading: 'Resultado', content: params.rawText.slice(0, 10000) }],
    tables: [],
    comparisons: [],
    sources: Array.from(sourceMap.values()).slice(0, 24),
    conclusions: [],
    recommendations: [],
    browserDirective: params.browserDirectiveFallback,
    createdAtMs: now,
    usedMemory: params.usedMemory,
    projectId: params.projectId,
    modelUsed: params.modelUsed,
  };
}

// ---------- 1. Morph AI Hub Orchestrator ----------

export async function createHubPlan(body: {
  objective: string;
  memoryContext?: string;
}): Promise<HubOrchestrationPlan> {
  const check = validateHubObjective(body.objective);
  if (!check.valid) {
    const err = new Error(check.error) as any;
    err.statusCode = 400;
    throw err;
  }

  const departmentList = `
- business_center (Business Center: planos de negócio, mercado, fornecedores, concorrentes)
- shopping (Shopping Intelligence: comparar produtos, preços reais, lojas)
- creator (AI Creator: roteiros, anúncios, legendas, briefings audiovisuais)
- documents (Document Studio: CV, cartas, propostas, relatórios, apresentações, roteiros)
- website_builder (Website Builder: planeamento de loja online, site ou landing page)
- developer_studio (Developer Studio: arquitetura técnica, apps, scripts, integrações)
- communication (Communication Center: e-mails, respostas, propostas enviadas)
- academy (Learning Academy: tutor, planos de estudo, cursos, exercícios)
- data_intelligence (Data Intelligence: tabelas, métricas, padrões, previsões)
- translator (AI Translator: tradução e localização)
- meetings (AI Meeting Assistant: atas, decisões, tarefas de reuniões)
- travel (Travel Assistant: itinerários, alojamento, transporte, vistos)
- career (Career Assistant: emprego remoto, CV, candidaturas, entrevistas)
- finance (Finance Organizer: orçamento, receitas/despesas, poupança)
- health (Health Information: informação educativa de saúde, perguntas para médico)
- legal (Legal Information: conceitos jurídicos por jurisdição, leis públicas)
- agents (AI Agents: business, marketing, freelancer, research, study, social_media, shopping, developer)
- personal (Personal Assistant: agenda, lembretes, organização semanal)
`.trim();

  const sys = `És o cérebro orquestrador central do Morph AI Hub.
Interpreta o objetivo do utilizador e monta um plano seletivo de trabalho usando APENAS os departamentos estritamente necessários (normalmente 3 a 6 etapas; NUNCA atives todos os departamentos sem necessidade).

Departamentos válidos:
${departmentList}

Devolve ESTRITAMENTE JSON válido:
{
  "interpretedGoal": "Título curto e claro do objetivo interpretado",
  "problemSummary": "Enquadramento conciso do problema e da estratégia de coordenação (2 a 3 frases).",
  "humanAttentionPoints": ["Decisão ou confirmação que depende do utilizador (ex.: aprovar orçamento, validar vistos, confirmar envio de e-mail)"],
  "steps": [
    {
      "id": "step_1",
      "order": 1,
      "title": "Nome claro da etapa",
      "departmentId": "business_center",
      "agentId": "business",
      "rationale": "Porque este departamento foi escolhido para este objetivo.",
      "instruction": "Instrução objetiva e contextualizada que este departamento deve executar.",
      "dependsOnIds": [],
      "requiresHumanApproval": false,
      "browserDirective": "Instrução opcional para executar diretamente no navegador autónomo."
    }
  ]
}
Regras:
- Responde sempre em português.
- Usa apenas valores de "departmentId" exatos da lista acima.
- Marca "requiresHumanApproval": true quando envolver compras, pagamentos, envio de mensagens, decisões legais/médicas ou ações externas sensíveis.`;

  const userInput = `Objetivo do utilizador:\n${body.objective.trim()}${
    body.memoryContext ? `\n\nContexto autorizado da memória do utilizador:\n${body.memoryContext.slice(0, 2500)}` : ''
  }`;

  const { rawText, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input: userInput,
    useSearch: false,
  });

  const parsed = parseJsonLoose(rawText);
  if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    const err = new Error('O AI Hub não conseguiu estruturar o plano. Tente reformular o seu objetivo com mais detalhes.') as any;
    err.statusCode = 502;
    throw err;
  }

  const now = Date.now();
  const steps: HubPlanStep[] = parsed.steps.slice(0, 8).map((s: any, idx: number) => {
    const rawDept = String(s?.departmentId || 'agents').trim();
    const deptId: SuperHubSectionId = isValidDepartmentId(rawDept) ? rawDept : 'agents';
    return {
      id: String(s?.id || `step_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `step_${idx + 1}`,
      order: idx + 1,
      title: String(s?.title || `Etapa ${idx + 1}`).slice(0, 120),
      departmentId: deptId,
      ...(typeof s?.agentId === 'string' && s.agentId.trim() ? { agentId: s.agentId.trim().slice(0, 40) } : {}),
      rationale: String(s?.rationale || 'Departamento selecionado pelo Morph AI Hub.').slice(0, 400),
      instruction: String(s?.instruction || body.objective).slice(0, 1500),
      dependsOnIds: Array.isArray(s?.dependsOnIds)
        ? s.dependsOnIds.map((d: any) => String(d || '')).filter(Boolean).slice(0, 6)
        : [],
      requiresHumanApproval: Boolean(s?.requiresHumanApproval),
      enabled: true,
      ...(typeof s?.browserDirective === 'string' && s.browserDirective.trim()
        ? { browserDirective: s.browserDirective.trim().slice(0, 400) }
        : {}),
      status: 'pending',
    };
  });

  const selectedDepartments = Array.from(new Set(steps.map((s) => s.departmentId)));
  return {
    id: `plan_${now}_${Math.random().toString(36).slice(2, 7)}`,
    userObjective: body.objective.trim().slice(0, 3500),
    interpretedGoal: String(parsed.interpretedGoal || body.objective).slice(0, 180),
    problemSummary: String(parsed.problemSummary || '').slice(0, 1200),
    selectedDepartments,
    humanAttentionPoints: Array.isArray(parsed.humanAttentionPoints)
      ? parsed.humanAttentionPoints.slice(0, 8).map((p: any) => String(p || '').slice(0, 300)).filter(Boolean)
      : [],
    steps,
    status: 'draft',
    modelUsed,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export async function executeHubStep(body: {
  objective: string;
  stepTitle: string;
  departmentId: string;
  instruction: string;
  previousContext?: string;
  memoryContext?: string;
}): Promise<EcosystemExecutionResult> {
  const deptId = isValidDepartmentId(body.departmentId) ? body.departmentId : 'agents';
  const spec = DEPARTMENT_SPECS[deptId];
  const deptName = spec?.name || deptId.replace(/_/g, ' ');
  const safetyNote = spec?.disclaimer ? `\nNota obrigatória: ${spec.disclaimer}` : '';

  const sys = `És o departamento "${deptName}" a executar uma etapa coordenada pelo Morph AI Hub.${safetyNote}
Responde com profundidade prática, mantendo coerência com os resultados já produzidos pelas etapas anteriores.

${buildResultContract()}`;

  const promptParts = [
    `Objetivo global do utilizador:\n${String(body.objective || '').slice(0, 2000)}`,
    `Etapa atual: ${String(body.stepTitle || deptName).slice(0, 180)}`,
    `Instrução específica:\n${String(body.instruction || '').slice(0, 2500)}`,
  ];
  if (body.previousContext?.trim()) {
    promptParts.push(`Contexto partilhado das etapas anteriores:\n${body.previousContext.slice(0, 6000)}`);
  }
  if (body.memoryContext?.trim()) {
    promptParts.push(`Preferências autorizadas do utilizador:\n${body.memoryContext.slice(0, 2000)}`);
  }

  const noSearchDepts = new Set(['communication', 'documents', 'translator', 'meetings']);
  const useSearch = !noSearchDepts.has(deptId);
  const fullPrompt = promptParts.join('\n\n');
  const { rawText, sources, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input: fullPrompt,
    useSearch,
    useUrlContext: /https?:\/\//i.test(fullPrompt),
  });

  return hydrateExecutionResult({
    sourceId: deptId,
    sourceName: deptName,
    objective: body.stepTitle || body.objective.slice(0, 200),
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: body.instruction.slice(0, 350),
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
  });
}

// ---------- 2. Unified Department Runner ----------

export async function runDepartmentTask(body: {
  departmentId: string;
  modeId?: string;
  prompt: string;
  fields?: Record<string, string>;
  memoryContext?: string;
  projectId?: string;
}): Promise<EcosystemExecutionResult> {
  const prompt = String(body.prompt || '').trim();
  const fieldPairs = Object.entries(body.fields || {})
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    .map(([k, v]) => `- ${k}: ${v.trim().slice(0, 3000)}`);

  if (!prompt && fieldPairs.length === 0) {
    const err = new Error('Preencha pelo menos um campo ou escreva o seu pedido.') as any;
    err.statusCode = 400;
    throw err;
  }

  const spec = DEPARTMENT_SPECS[body.departmentId];
  const deptName = spec?.name || body.departmentId;
  const mode = spec?.modes.find((m) => m.id === body.modeId);
  const disclaimerRule = spec?.disclaimer
    ? `\nObrigatório respeitar este enquadramento: ${spec.disclaimer}`
    : '';
  const jurisdictionRule = spec?.requiresJurisdiction
    ? `\nIndica sempre explicitamente a jurisdição/país analisado e cita fontes legislativas ou oficiais verificáveis. Se a jurisdição não estiver clara, sinaliza isso logo no resumo.`
    : '';
  const shoppingRule =
    body.departmentId === 'shopping'
      ? `\nNUNCA inventes preços exatos, descontos ou links de lojas. Se não encontrares preço confirmado via pesquisa web, indica explicitamente "Preço não confirmado — verificar na loja".`
      : '';

  const systemInstruction = `És o departamento "${deptName}"${mode ? ` (modo: ${mode.label})` : ''} do Morph Browser AI.${disclaimerRule}${jurisdictionRule}${shoppingRule}

${buildResultContract()}`;

  const docTemplate =
    body.departmentId === 'documents'
      ? DOCUMENT_TEMPLATES.find((t) => t.id === body.modeId)
      : undefined;

  const userPrompt = [
    docTemplate ? `Tipo de documento: ${docTemplate.label} (${docTemplate.description})` : '',
    prompt || mode?.defaultPrompt || 'Executa o pedido com qualidade profissional.',
    fieldPairs.length > 0 ? `Dados fornecidos:\n${fieldPairs.join('\n')}` : '',
    body.memoryContext ? `Memória autorizada:\n${body.memoryContext.slice(0, 2200)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const useSearch =
    body.departmentId === 'documents' || body.departmentId === 'communication' || body.departmentId === 'creator'
      ? /https?:\/\//i.test(userPrompt)
      : spec?.requiresWebGrounding !== false;

  const { rawText, sources, modelUsed } = await runTextInteraction({
    systemInstruction,
    input: userPrompt,
    useSearch,
    useUrlContext: /https?:\/\//i.test(userPrompt),
  });

  return hydrateExecutionResult({
    sourceId: body.departmentId,
    sourceName: mode ? `${deptName} · ${mode.label}` : deptName,
    objective: (prompt || mode?.label || deptName).slice(0, 240),
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: (prompt || fieldPairs[0] || deptName).slice(0, 350),
    modelUsed,
    usedMemory: Boolean(body.memoryContext),
    projectId: body.projectId,
  });
}

// ---------- 3. Multimodal AI Vision ----------

export async function analyzeVisionImage(body: {
  imageBase64: string;
  mimeType: string;
  prompt: string;
  mode?: 'analyze' | 'ocr' | 'chart' | 'ui_screenshot';
}): Promise<EcosystemExecutionResult> {
  const mime = String(body.mimeType || 'image/jpeg').trim();
  if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(mime)) {
    const err = new Error('Formato de imagem inválido. Envie PNG, JPG, WebP ou GIF.') as any;
    err.statusCode = 400;
    throw err;
  }
  const cleanB64 = String(body.imageBase64 || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').trim();
  if (!cleanB64 || cleanB64.length > 10_000_000) {
    const err = new Error('Imagem em falta ou demasiado grande (limite ~7 MB).') as any;
    err.statusCode = 400;
    throw err;
  }

  const modeHint =
    body.mode === 'ocr'
      ? 'Extrai fielmente todo o texto visível (OCR), preservando estrutura, números e tabelas.'
      : body.mode === 'chart'
        ? 'Lê os eixos, legendas e valores aproximados do gráfico, identifica tendências e resume conclusões.'
        : body.mode === 'ui_screenshot'
          ? 'Analisa esta captura de ecrã, descreve elementos, problemas de usabilidade e texto relevante.'
          : 'Analisa detalhadamente a imagem, identifica objetos, contexto, texto visível e informações úteis.';

  const userQuestion = String(body.prompt || '').trim() || modeHint;
  const sys = `És o departamento AI Vision do Morph Browser AI. ${modeHint}\n\n${buildResultContract()}`;

  const { rawText, sources, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input: [
      { type: 'image', mime_type: mime === 'image/jpg' ? 'image/jpeg' : mime, data: cleanB64 },
      { type: 'text', text: userQuestion.slice(0, 2000) },
    ],
    useSearch: false,
  });

  return hydrateExecutionResult({
    sourceId: 'vision',
    sourceName: 'AI Vision',
    objective: userQuestion.slice(0, 200),
    rawText,
    groundingSources: sources,
    browserDirectiveFallback: 'Pesquisar sobre o conteúdo identificado na imagem',
    modelUsed,
    usedMemory: false,
  });
}

// ---------- 4. AI Translator ----------

export async function translateTextWithAi(body: {
  text: string;
  sourceLang: string;
  targetLang: string;
  tone?: string;
  context?: string;
}): Promise<{
  translatedText: string;
  detectedLanguage: string;
  notes: string[];
  modelUsed: string;
}> {
  const text = String(body.text || '').trim();
  if (!text) {
    const err = new Error('Escreva ou cole o texto a traduzir.') as any;
    err.statusCode = 400;
    throw err;
  }
  const targetLang = String(body.targetLang || 'English').trim();
  const sys = `És o tradutor profissional do Morph Browser AI. Traduz preservando fielmente significado, formatação, listas, nomes próprios e tom pedido.
Devolve ESTRITAMENTE JSON válido:
{
  "detectedLanguage": "Idioma detetado",
  "translatedText": "Tradução completa com a mesma estrutura do original",
  "notes": ["Nota curta sobre expressões adaptadas (opcional)"]
}`;

  const input = `Idioma de origem: ${body.sourceLang || 'Auto-detetar'}
Idioma de destino: ${targetLang}
Tom pretendido: ${body.tone || 'Natural e fiel'}
${body.context ? `Contexto: ${body.context.slice(0, 500)}\n` : ''}
Texto a traduzir:
${text.slice(0, 14000)}`;

  const { rawText, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input,
    useSearch: false,
  });

  const parsed = parseJsonLoose(rawText);
  return {
    translatedText: String(parsed?.translatedText || rawText).trim(),
    detectedLanguage: String(parsed?.detectedLanguage || body.sourceLang || 'Detetado automaticamente').slice(0, 80),
    notes: Array.isArray(parsed?.notes) ? parsed.notes.slice(0, 6).map((n: any) => String(n || '').slice(0, 240)) : [],
    modelUsed,
  };
}

// ---------- 5. AI Meeting Assistant ----------

export async function summarizeMeetingTranscript(body: {
  title: string;
  participants?: string;
  transcript: string;
  consentConfirmed: boolean;
}): Promise<{
  summary: string;
  keyTopics: string[];
  decisions: string[];
  actionItems: Array<{ title: string; owner: string; dueHint: string }>;
  minutesMarkdown: string;
  modelUsed: string;
}> {
  if (!body.consentConfirmed) {
    const err = new Error('Confirme o consentimento dos participantes antes de processar a transcrição.') as any;
    err.statusCode = 400;
    throw err;
  }
  const transcript = String(body.transcript || '').trim();
  if (transcript.length < 20) {
    const err = new Error('Cole uma transcrição ou notas de reunião com pelo menos 20 caracteres.') as any;
    err.statusCode = 400;
    throw err;
  }

  const sys = `És o AI Meeting Assistant do Morph Browser AI. Organiza reuniões reais de forma rigorosa sem inventar decisões nem responsáveis que não constem no texto.
Devolve ESTRITAMENTE JSON válido em português:
{
  "summary": "Resumo executivo da reunião (2 a 4 frases).",
  "keyTopics": ["Tópico principal 1"],
  "decisions": ["Decisão tomada 1"],
  "actionItems": [{ "title": "Tarefa objetiva", "owner": "Responsável ou Não definido", "dueHint": "Prazo ou Sem prazo" }],
  "minutesMarkdown": "Ata formal completa em Markdown pronta a guardar ou exportar."
}`;

  const { rawText, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input: `Título: ${String(body.title || 'Reunião').slice(0, 180)}
Participantes: ${String(body.participants || 'Não especificado').slice(0, 400)}

Transcrição / notas:
${transcript.slice(0, 20000)}`,
    useSearch: false,
  });

  const parsed = parseJsonLoose(rawText);
  return {
    summary: String(parsed?.summary || rawText.slice(0, 600)).slice(0, 3000),
    keyTopics: Array.isArray(parsed?.keyTopics) ? parsed.keyTopics.slice(0, 12).map((t: any) => String(t || '').slice(0, 200)) : [],
    decisions: Array.isArray(parsed?.decisions) ? parsed.decisions.slice(0, 15).map((d: any) => String(d || '').slice(0, 260)) : [],
    actionItems: Array.isArray(parsed?.actionItems)
      ? parsed.actionItems.slice(0, 20).map((a: any) => ({
          title: String(a?.title || '').slice(0, 220),
          owner: String(a?.owner || 'Não definido').slice(0, 80),
          dueHint: String(a?.dueHint || 'Sem prazo').slice(0, 80),
        })).filter((a: any) => a.title.length > 0)
      : [],
    minutesMarkdown: String(parsed?.minutesMarkdown || rawText).slice(0, 16000),
    modelUsed,
  };
}

// ---------- 6. Data Intelligence & Finance AI Analysis ----------

export async function analyzeTabularData(body: {
  datasetName: string;
  rowCount: number;
  columnStats: any[];
  sampleRows: any[];
  question?: string;
}): Promise<{
  summary: string;
  patterns: string[];
  anomalies: string[];
  recommendations: string[];
  modelUsed: string;
}> {
  const sys = `És o analista do departamento Data Intelligence do Morph Browser AI. Analisa apenas os dados reais fornecidos sem inventar valores ausentes.
Devolve ESTRITAMENTE JSON válido em português:
{
  "summary": "Resumo executivo claro com números exatos das estatísticas fornecidas.",
  "patterns": ["Padrão ou tendência observada"],
  "anomalies": ["Valor atípico, concentração ou limitação encontrada"],
  "recommendations": ["Ação prática baseada nos dados"]
}`;

  const input = `Conjunto de dados: ${String(body.datasetName || 'Dados').slice(0, 120)}
Total de linhas: ${Number(body.rowCount) || 0}
Pergunta do utilizador: ${String(body.question || 'Identifica tendências, comparações, padrões e conclusões práticas.').slice(0, 500)}

Estatísticas por coluna:
${JSON.stringify(body.columnStats || []).slice(0, 6000)}

Amostra de linhas (primeiras linhas):
${JSON.stringify((body.sampleRows || []).slice(0, 20)).slice(0, 6000)}`;

  const { rawText, modelUsed } = await runTextInteraction({
    systemInstruction: sys,
    input,
    useSearch: false,
  });

  const parsed = parseJsonLoose(rawText);
  return {
    summary: String(parsed?.summary || rawText.slice(0, 800)).slice(0, 3000),
    patterns: Array.isArray(parsed?.patterns) ? parsed.patterns.slice(0, 8).map((x: any) => String(x || '').slice(0, 260)) : [],
    anomalies: Array.isArray(parsed?.anomalies) ? parsed.anomalies.slice(0, 8).map((x: any) => String(x || '').slice(0, 260)) : [],
    recommendations: Array.isArray(parsed?.recommendations) ? parsed.recommendations.slice(0, 8).map((x: any) => String(x || '').slice(0, 260)) : [],
    modelUsed,
  };
}

// ---------- 7. Media Capabilities & Conditional Paid v1beta Routes ----------

export function getMediaCapabilities(): MediaCapabilitiesStatus {
  const hasApiKey = Boolean(getApiKey());
  return {
    hasApiKey,
    checkedAtMs: Date.now(),
    textAndResearch: {
      available: hasApiKey,
      model: PRIMARY_TEXT_MODEL,
      tier: 'free',
      reason: hasApiKey ? undefined : 'GEMINI_API_KEY não configurada no servidor.',
    },
    visionOcr: {
      available: hasApiKey,
      model: PRIMARY_TEXT_MODEL,
      tier: 'free',
      reason: hasApiKey ? undefined : 'GEMINI_API_KEY não configurada no servidor.',
    },
    vectorGraphicFallback: {
      available: true,
      model: 'Chromium SVG/PNG',
      tier: 'free',
    },
    imageGen: {
      available: hasApiKey,
      model: IMAGE_MODEL_FAST,
      tier: 'paid',
      reason: hasApiKey
        ? 'Requer conta/chave Gemini paga para modelos de imagem; se indisponível, o erro real será apresentado.'
        : 'GEMINI_API_KEY não configurada.',
    },
    videoGen: {
      available: hasApiKey,
      model: VIDEO_MODEL,
      tier: 'paid',
      reason: hasApiKey
        ? 'Requer acesso v1beta pago (Omni Video). Caso não autorizado, gere o roteiro/storyboard gratuitamente.'
        : 'GEMINI_API_KEY não configurada.',
    },
    musicGen: {
      available: hasApiKey,
      model: MUSIC_MODEL,
      tier: 'paid',
      reason: hasApiKey
        ? 'Requer acesso v1beta pago (Lyria). Caso não autorizado, gere briefing e letra gratuitamente.'
        : 'GEMINI_API_KEY não configurada.',
    },
    ttsNeural: {
      available: hasApiKey,
      model: TTS_MODEL,
      tier: 'paid',
      reason: hasApiKey
        ? 'Requer acesso v1beta TTS; em alternativa o navegador oferece leitura por voz local.'
        : 'GEMINI_API_KEY não configurada.',
    },
    audioTranscribe: {
      available: hasApiKey,
      model: TRANSCRIBE_MODEL,
      tier: 'paid',
      reason: hasApiKey
        ? 'Requer acesso v1beta de transcrição; pode sempre colar a transcrição em texto.'
        : 'GEMINI_API_KEY não configurada.',
    },
  };
}

function mapMediaError(err: any, featureLabel: string): { status: number; payload: any } {
  const msg = String(err?.message || 'Erro desconhecido');
  const status = typeof err?.status === 'number' ? err.status : typeof err?.statusCode === 'number' ? err.statusCode : 0;
  const isBillingOrAuth =
    status === 401 ||
    status === 403 ||
    status === 404 ||
    /not found|permission|billing|paid|quota|api key|403|404|tier|unsupported/i.test(msg);

  return {
    status: isBillingOrAuth ? 402 : status === 429 ? 429 : 502,
    payload: {
      available: false,
      requiresPaidKey: isBillingOrAuth,
      error: isBillingOrAuth
        ? `${featureLabel} não está ativo para a chave Gemini atual (${msg.slice(0, 180)}). Pode continuar a usar roteiros, briefings e gráficos vetoriais gratuitos.`
        : `Falha em ${featureLabel}: ${msg.slice(0, 220)}`,
    },
  };
}

function extractInlineMedia(interaction: any, targetType: 'image' | 'audio' | 'video'): { data: string; mimeType: string } | null {
  const blocks: any[] = [];
  if (Array.isArray(interaction?.outputs)) blocks.push(...interaction.outputs);
  if (Array.isArray(interaction?.steps)) blocks.push(...interaction.steps);

  for (const b of blocks) {
    if (b?.type === targetType && typeof b?.data === 'string' && b.data.length > 0) {
      return { data: b.data, mimeType: String(b.mime_type || b.mimeType || '') };
    }
    if (Array.isArray(b?.content)) {
      for (const c of b.content) {
        if (c?.type === targetType && typeof c?.data === 'string' && c.data.length > 0) {
          return { data: c.data, mimeType: String(c.mime_type || c.mimeType || '') };
        }
      }
    }
  }
  return null;
}

export async function generateCreatorImage(body: {
  prompt: string;
  aspectRatio?: string;
  highQuality?: boolean;
  referenceImageBase64?: string;
  referenceMimeType?: string;
}): Promise<{ dataUrl: string; mimeType: string; modelUsed: string }> {
  const prompt = sanitizeMediaPrompt(body.prompt);
  if (prompt.length < 3) {
    const err = new Error('Descreva a imagem que pretende gerar.') as any;
    err.statusCode = 400;
    throw err;
  }
  const aspectRatio = ['1:1', '16:9', '9:16', '4:3', '3:4'].includes(String(body.aspectRatio))
    ? String(body.aspectRatio)
    : '1:1';
  const model = body.highQuality ? IMAGE_MODEL_PRO : IMAGE_MODEL_FAST;
  const ai = body.highQuality ? getMediaBetaAi() : getFreeAi();

  const input: any = body.referenceImageBase64
    ? [
        {
          type: 'image',
          mime_type: body.referenceMimeType || 'image/jpeg',
          data: String(body.referenceImageBase64).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, ''),
        },
        { type: 'text', text: prompt },
      ]
    : prompt;

  try {
    const interaction = await ai.interactions.create({
      model,
      store: false,
      input,
      response_format: { type: 'image', aspect_ratio: aspectRatio },
    } as any);
    const media = extractInlineMedia(interaction, 'image');
    if (!media) throw new Error('O modelo não devolveu dados de imagem.');
    const mimeType = media.mimeType || 'image/png';
    return {
      dataUrl: `data:${mimeType};base64,${media.data}`,
      mimeType,
      modelUsed: model,
    };
  } catch (err: any) {
    const mapped = mapMediaError(err, 'Geração de imagem IA');
    const wrapped = new Error(mapped.payload.error) as any;
    wrapped.statusCode = mapped.status;
    wrapped.payload = mapped.payload;
    throw wrapped;
  }
}

export async function generateCreatorVideo(body: {
  prompt: string;
  aspectRatio?: string;
}): Promise<{ dataUrl: string; mimeType: string; modelUsed: string }> {
  const prompt = sanitizeMediaPrompt(body.prompt);
  if (prompt.length < 5) {
    const err = new Error('Descreva a cena do vídeo que pretende gerar.') as any;
    err.statusCode = 400;
    throw err;
  }
  const ai = getMediaBetaAi();
  try {
    const interaction = await ai.interactions.create({
      model: VIDEO_MODEL,
      store: false,
      input: prompt,
      response_format: {
        type: 'video',
        aspect_ratio: body.aspectRatio === '9:16' ? '9:16' : '16:9',
      },
    } as any);
    const media = extractInlineMedia(interaction, 'video');
    if (!media) throw new Error('O modelo não devolveu vídeo.');
    const mimeType = media.mimeType || 'video/mp4';
    return {
      dataUrl: `data:${mimeType};base64,${media.data}`,
      mimeType,
      modelUsed: VIDEO_MODEL,
    };
  } catch (err: any) {
    const mapped = mapMediaError(err, 'Geração de vídeo IA');
    const wrapped = new Error(mapped.payload.error) as any;
    wrapped.statusCode = mapped.status;
    wrapped.payload = mapped.payload;
    throw wrapped;
  }
}

export async function generateCreatorMusic(body: {
  prompt: string;
}): Promise<{ dataUrl: string; mimeType: string; modelUsed: string }> {
  const prompt = sanitizeMediaPrompt(body.prompt);
  if (prompt.length < 5) {
    const err = new Error('Descreva o estilo, ritmo e clima da música.') as any;
    err.statusCode = 400;
    throw err;
  }
  const ai = getMediaBetaAi();
  try {
    const interaction = await ai.interactions.create({
      model: MUSIC_MODEL,
      store: false,
      input: prompt,
      response_format: { type: 'audio', mime_type: 'audio/mpeg' },
    } as any);
    const media = extractInlineMedia(interaction, 'audio');
    if (!media) throw new Error('O modelo não devolveu áudio musical.');
    const mimeType = media.mimeType || 'audio/mpeg';
    return {
      dataUrl: `data:${mimeType};base64,${media.data}`,
      mimeType,
      modelUsed: MUSIC_MODEL,
    };
  } catch (err: any) {
    const mapped = mapMediaError(err, 'Geração de música IA (Lyria)');
    const wrapped = new Error(mapped.payload.error) as any;
    wrapped.statusCode = mapped.status;
    wrapped.payload = mapped.payload;
    throw wrapped;
  }
}

export async function generateCreatorTts(body: {
  text: string;
  voice?: string;
}): Promise<{ dataUrl: string; mimeType: string; modelUsed: string }> {
  const text = String(body.text || '').trim().slice(0, 2500);
  if (text.length < 2) {
    const err = new Error('Escreva o texto que pretende converter em voz.') as any;
    err.statusCode = 400;
    throw err;
  }
  const ai = getAudioBetaAi();
  try {
    const interaction = await ai.interactions.create({
      model: TTS_MODEL,
      store: false,
      input: text,
      response_format: { type: 'audio' },
      generation_config: body.voice ? { speech_config: { voice: String(body.voice).slice(0, 40) } } : undefined,
    } as any);
    const media = extractInlineMedia(interaction, 'audio');
    if (!media) throw new Error('O modelo TTS não devolveu áudio.');
    const mimeType = media.mimeType || 'audio/wav';
    return {
      dataUrl: `data:${mimeType};base64,${media.data}`,
      mimeType,
      modelUsed: TTS_MODEL,
    };
  } catch (err: any) {
    const mapped = mapMediaError(err, 'Voz neural Gemini TTS');
    const wrapped = new Error(mapped.payload.error) as any;
    wrapped.statusCode = mapped.status;
    wrapped.payload = mapped.payload;
    throw wrapped;
  }
}

export async function transcribeCreatorAudio(body: {
  audioBase64: string;
  mimeType: string;
}): Promise<{ transcript: string; modelUsed: string }> {
  const mime = String(body.mimeType || 'audio/mp3').trim();
  const cleanB64 = String(body.audioBase64 || '').replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
  if (!cleanB64 || cleanB64.length > 15_000_000) {
    const err = new Error('Áudio inválido ou demasiado grande (limite ~10 MB).') as any;
    err.statusCode = 400;
    throw err;
  }
  const ai = getAudioBetaAi();
  try {
    const interaction = await ai.interactions.create({
      model: TRANSCRIBE_MODEL,
      store: false,
      input: [
        { type: 'audio', mime_type: mime, data: cleanB64 },
        { type: 'text', text: 'Transcreve fielmente este áudio no idioma original.' },
      ],
    } as any);
    const transcript = String((interaction as any)?.output_text || '').trim();
    if (!transcript) throw new Error('Não foi possível extrair texto do áudio.');
    return { transcript, modelUsed: TRANSCRIBE_MODEL };
  } catch (err: any) {
    const mapped = mapMediaError(err, 'Transcrição de áudio IA');
    const wrapped = new Error(mapped.payload.error) as any;
    wrapped.statusCode = mapped.status;
    wrapped.payload = mapped.payload;
    throw wrapped;
  }
}
