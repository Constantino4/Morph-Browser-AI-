import { isEducationalAuthQuestion, normalizeActionText } from './intent-routing';

export interface ExecutorInteractiveElement {
  id: string;
  tag?: string;
  type?: string;
  text?: string;
  ariaLabel?: string;
  placeholder?: string;
  href?: string;
  name?: string;
}

const MANUAL_DELEGATION_PHRASES = [
  /\bsegue\s+(?:estes|esses|os)\s+passos\b/i,
  /\bsiga\s+(?:estes|esses|os)\s+passos\b/i,
  /\bpassos\s+(?:simples|seguintes)\s*(?:para|do|:)/i,
  /\bvamos\s+dar\s+os\s+passos\s+seguintes\b/i,
  /\bve\s+a\s+aba\s+que\s+acabei\s+de\s+abrir\b/i,
  /\bclica\s+no\s+botao\b/i,
  /\bclique\s+no\s+botao\b/i,
  /\bclica\s+(?:em|para\s+entrar|para\s+criar|num\s+produto)\b/i,
  /\bclique\s+(?:em|para\s+entrar|para\s+criar|num\s+produto)\b/i,
  /\bcarrega\s+no\s+botao\b/i,
  /\bdepois\s+de\s+(?:entrares|entrar|fazeres\s+login|iniciares\s+sessao|acederes)\b/i,
  /\bolha\s+para\s+o\s+menu\b/i,
  /\bvai\s+ao\s+menu\b/i,
  /\bno\s+canto\s+superior\b.*\bclica\b/i,
  /\bcopia\s+o\s+codigo\s+longo\b/i,
  /\bcola(?:s)?\s+(?:aquela|essa|a)\s+chave\b/i,
  /\bvais\s+adicionar\s+um\s+bloco\b/i,
  /\bpara\s+(?:o\s+)?por\s+a\s+funcionar\s*:/i,
  /\bpara\s+comecares\s*:/i,
  /\bfiz\s+o\s+seguinte\s+para\s+te\s+facilitar\b/i,
  /\bvais\s+ver\s+uma\s+barra\b/i,
  /\bclick\s+the\s+(?:log\s*in|sign\s*in|create|button)\b/i,
  /\bfollow\s+these\s+steps\b/i,
  /\bindico(?:\s+te)?\s+(?:exatamente\s+)?onde\s+clicar/i,
  /\bpara\s+copiares\s+o\s+teu\s+link\b/i,
  /\bqueres\s+que\s+eu\s+(?:entre|abra|va|procure|pesquise|clique|gere)\b/i,
  /\bpreferes\s+que\s+eu\s+(?:faca|procure|abra|pesquise)\b/i,
  /\bpor\s+qual\s+destes\b/i,
  /\bqual\s+destes\s+(?:produtos|caminhos|opcoes)\b/i,
  /\bdiz\s+me\s+qual\s+(?:e\s+o\s+nicho|categoria|destes|te\s+agrada)\b/i,
  /\bassim\s+que\s+me\s+disseres\s+(?:o\s+tema|a\s+categoria|o\s+nicho|qual)\b/i,
  /\bposso\s+navegar\s+contigo\b/i,
  /\babro\s+a\s+pagina\s+exata\s+e\s+indico\b/i,
];

const NUMBERED_ACTION_CHECKLIST =
  /(?:^|\n)\s*1\.\s*(?:\*\*)?(?:entrar|clica|clique|carrega|acede|acessa|vai\s+a|vai\s+ao|abre|abrir|criar\s+um|cria\s+um|ligar\s+a|copia|cola|escolhe|seleciona|preenche|faz\s+login|faca\s+login|inicia\s+sessao|com\s+a\s+tua\s+conta|log\s+in|sign\s+in|click)\b/i;

const REAL_BLOCKER_PATTERNS = [
  /\bcaptcha\b/i,
  /\brecaptcha\b/i,
  /\bturnstile\b/i,
  /\barkose\b/i,
  /\bcloudflare\b/i,
  /\banti[\s-]?bot\b/i,
  /\banti[\s-]?robot\b/i,
  /\b2fa\b/i,
  /\bdois\s+fatores\b/i,
  /\bduas\s+etapas\b/i,
  /\bcodigo\s+(?:sms|de\s+verificacao|otp|2fa)\b/i,
  /\bdesafio\s+de\s+seguranca\b/i,
  /\bhttp\s*(?:403|429|503)\b/i,
  /\brecusou\s+a\s+autorizacao\b/i,
  /\butilizador\s+recusou\b/i,
  /\bnao\s+autorizou\b/i,
  /\bbloqueio\s+(?:anti|externo|regional)\b/i,
  /\bconsentimento\s+(?:google\s+)?oauth\b/i,
  /\bautenticacao\s+de\s+dois\s+fatores\b/i,
  /\bpalavra[\s-]?passe\s+(?:manual|diretamente)\b/i,
];

const ACTION_OBJECTIVE_PATTERN =
  /\b(?:abre|abra|abrir|entra|entrar|acede|aceder|acessa|acessar|login|loguin|signin|signup|criar|cria|crie|create|nova\s+conta|conta|registar|registrar|cadastrar|configura|configurar|setup|gera|gerar|chave|api\s*key|token|secret|bot|chatbot|typebot|manychat|automacao|workflow|painel|dashboard|afiliado|associado|sitestripe|link\s+de|links\s+de|gera\s+links|produto|produtos|cozinha|baixa|baixar|descarrega|descarregar|download|transferir|ficheiro|arquivo|pdf|clica|clicar|preenche|preencher|submete|submeter|envia|enviar|ativa|ativar|liga|ligar|conecta|conectar|sessao|logado|logada|que\s+veres|sugere|sugerir|mostra|mostrar)\b/i;

const NOISE_ELEMENT_PATTERN =
  /\b(?:cookie|cookies|consent|privacy|privacidade|politica|terms|termos|legal|gdpr|careers|carreiras|jobs|press|imprensa|about\s+us|sobre\s+nos|skip\s+to|voltar\s+ao\s+topo|back\s+to\s+top|language|idioma|newsletter|unsubscribe|cancelar\s+subscricao|sair|log\s*out|logout|sign\s*out|delete\s+account|apagar\s+conta|excluir\s+conta)\b/i;

const AUTH_ENTRY_PATTERN =
  /\b(?:continue\s+with\s+google|sign\s+in\s+with\s+google|log\s+in\s+with\s+google|entrar\s+com\s+(?:o\s+)?google|continuar\s+com\s+(?:o\s+)?google|iniciar\s+sessao\s+com\s+(?:o\s+)?google|google\s+sso|log\s*in|login|sign\s*in|signin|entrar|iniciar\s+sessao|acessar\s+conta|aceder\s+a\s+conta|sign\s*up|signup|criar\s+conta|create\s+account|registar|registrar|cadastrar|get\s+started|start\s+free|start\s+now|try\s+now|try\s+free|comecar|dashboard|painel|open\s+dashboard|go\s+to\s+dashboard)\b/i;

const KEY_OR_CREATE_PATTERN =
  /\b(?:api\s*keys?|chaves?\s+de\s+api|create\s+new\s+secret\s+key|create\s+key|nova\s+chave|create\s+a\s+typebot|create\s+from\s+scratch|create\s+new|create\s+bot|criar\s+bot|novo\s+bot|criar\s+projeto|new\s+project|criar|create|settings|definicoes|configuracoes|workspace|sitestripe|obter\s+link|texto|text|associados|afiliados|affiliates|gerar\s+link|get\s+link|mais\s+vendidos|best\s+sellers|download|baixar|descarregar)\b/i;

const STOP_WORDS = new Set([
  'para', 'como', 'mais', 'pelo', 'pela', 'com', 'sem', 'uma', 'uns', 'umas',
  'que', 'dos', 'das', 'nos', 'nas', 'por', 'este', 'esta', 'isso', 'aqui',
  'agora', 'tudo', 'fazer', 'faca', 'faz', 'quero', 'preciso', 'abre', 'abra',
  'abrir', 'entra', 'entrar', 'pagina', 'site', 'aba', 'conta', 'meu', 'minha',
  'the', 'and', 'for', 'with', 'from', 'your', 'this', 'that', 'open', 'into',
]);

function normalizeLoose(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getElementLabel(el: ExecutorInteractiveElement): string {
  return (el.text || el.ariaLabel || el.placeholder || el.name || '').trim();
}

function extractObjectiveKeywords(objective: string): string[] {
  const norm = normalizeLoose(objective);
  const tokens = norm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens)).slice(0, 12);
}

/**
 * Detects responses where the assistant stopped and handed a manual step-by-step
 * click tutorial back to the user instead of executing the actions itself.
 */
export function looksLikeManualInstructionDelegation(text: string): boolean {
  const raw = (text || '').trim();
  if (!raw) return false;
  const norm = normalizeLoose(raw);

  if (MANUAL_DELEGATION_PHRASES.some((re) => re.test(norm))) {
    return true;
  }
  if (NUMBERED_ACTION_CHECKLIST.test(norm)) {
    return true;
  }
  // Two or more explicit "clica/clique/carrega" directives addressed to the user
  const clickDirectives = norm.match(/\b(?:clica|clique|carrega|aperta|pressiona|copia|cola|escolhe)\s+(?:no|na|em|o|a|num|numa)\b/g);
  if (clickDirectives && clickDirectives.length >= 2) {
    return true;
  }
  return false;
}

/**
 * Checks whether the response genuinely reports an external technical/auth blocker
 * (CAPTCHA, 2FA, HTTP 403/Cloudflare, OAuth consent, or explicit user refusal).
 */
export function isRealExternalBlockerReported(text: string): boolean {
  const norm = normalizeLoose(text);
  if (!norm) return false;
  return REAL_BLOCKER_PATTERNS.some((re) => re.test(norm));
}

export function hasPlatformActionObjective(objective: string): boolean {
  if (!objective || isEducationalAuthQuestion(objective)) return false;
  const norm = normalizeActionText(objective);
  return ACTION_OBJECTIVE_PATTERN.test(norm);
}

function scoreElement(
  el: ExecutorInteractiveElement,
  objectiveKeywords: string[],
  wantsGoogle: boolean,
  wantsApiKey: boolean,
  wantsCreate: boolean
): number {
  const label = getElementLabel(el);
  const labelNorm = normalizeLoose(label);
  const hrefNorm = normalizeLoose(el.href || '');
  const combined = `${labelNorm} ${hrefNorm}`;

  if (!labelNorm && !hrefNorm) return -100;
  if (NOISE_ELEMENT_PATTERN.test(combined)) return -50;
  if (hrefNorm.startsWith('mailto:') || hrefNorm.startsWith('tel:') || hrefNorm === '#') return -20;

  let score = 0;
  const tag = (el.tag || '').toLowerCase();
  const type = (el.type || '').toLowerCase();

  if (tag === 'button' || type === 'submit') score += 12;
  if (tag === 'input' && type !== 'hidden' && type !== 'checkbox') score += 6;

  // Prefer short crisp button labels over giant wrapped nav cards
  if (labelNorm.length >= 2 && labelNorm.length <= 42) score += 6;
  else if (labelNorm.length > 90) score -= 8;

  if (wantsGoogle && /\bgoogle\b/.test(combined)) {
    score += 90;
  }
  if (wantsApiKey && /\b(?:api[\s_-]*keys?|chaves?\s+de\s+api|secret\s+key|tokens?)\b/.test(combined)) {
    score += 85;
  }
  if (wantsCreate && /\b(?:create|criar|new\s+|nova?\s+|from\s+scratch|get\s+started|start\s+free|comecar)\b/.test(combined)) {
    score += 45;
  }

  if (KEY_OR_CREATE_PATTERN.test(combined)) {
    score += 42;
  }
  if (AUTH_ENTRY_PATTERN.test(combined)) {
    score += 38;
  }

  for (const kw of objectiveKeywords) {
    if (labelNorm.includes(kw)) score += 18;
    else if (hrefNorm.includes(kw)) score += 8;
  }

  return score;
}

/**
 * Re-ranks interactive elements so auth, login, Google SSO, API keys, and create
 * buttons are NEVER buried behind 20 generic header/footer nav links.
 */
export function prioritizeInteractiveElements<T extends ExecutorInteractiveElement>(
  elements: T[],
  objective: string,
  limit = 30
): T[] {
  if (!Array.isArray(elements) || elements.length === 0) return [];
  const keywords = extractObjectiveKeywords(objective);
  const objNorm = normalizeLoose(objective);
  const wantsGoogle = /\bgoogle\b/.test(objNorm);
  const wantsApiKey = /\b(?:api\s*key|chave|token|secret)\b/.test(objNorm);
  const wantsCreate = /\b(?:cria|criar|crie|create|novo|nova|bot|typebot|projeto|project)\b/.test(objNorm);

  const scored = elements.map((el, index) => ({
    el,
    index,
    score: scoreElement(el, keywords, wantsGoogle, wantsApiKey, wantsCreate),
  }));

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return scored.slice(0, Math.max(1, limit)).map((s) => s.el);
}

/**
 * Selects the single best executable next action element on the current page.
 * Returns null if only noise/generic links remain.
 */
export function findNextExecutableActionElement<T extends ExecutorInteractiveElement>(
  elements: T[],
  objective: string
): T | null {
  if (!Array.isArray(elements) || elements.length === 0) return null;
  const keywords = extractObjectiveKeywords(objective);
  const objNorm = normalizeLoose(objective);
  const wantsGoogle = /\bgoogle\b/.test(objNorm);
  const wantsApiKey = /\b(?:api\s*key|chave|token|secret)\b/.test(objNorm);
  const wantsCreate = /\b(?:cria|criar|crie|create|novo|nova|bot|typebot|projeto|project)\b/.test(objNorm);

  let best: { el: T; score: number } | null = null;
  for (const el of elements) {
    const label = getElementLabel(el);
    const labelNorm = normalizeLoose(label);
    const hrefNorm = normalizeLoose(el.href || '');
    const combined = `${labelNorm} ${hrefNorm}`;
    if (!AUTH_ENTRY_PATTERN.test(combined) && !KEY_OR_CREATE_PATTERN.test(combined) && !keywords.some((kw) => labelNorm.includes(kw))) {
      continue;
    }
    const s = scoreElement(el, keywords, wantsGoogle, wantsApiKey, wantsCreate);
    if (s >= 35 && (!best || s > best.score)) {
      best = { el, score: s };
    }
  }
  return best ? best.el : null;
}

export interface PrematureFinishCheckInput {
  objective: string;
  summaryText: string;
  visitedRealHttpPage: boolean;
  didInteractiveActionThisRun: boolean;
  hitRealBlocker: boolean;
  userConfirmedDenial: boolean;
  nudgeCount: number;
  maxNudges?: number;
  interactiveElements: ExecutorInteractiveElement[];
}

export interface PrematureFinishCheckResult {
  block: boolean;
  reason?: string;
  suggestedElement?: ExecutorInteractiveElement;
}

/**
 * Server-side executor guard: blocks the agent from concluding with a manual
 * step-by-step click tutorial right after opening a page when real clickable
 * action/login elements are visible and no external blocker has occurred.
 */
export function shouldBlockPrematureFinish(input: PrematureFinishCheckInput): PrematureFinishCheckResult {
  const maxNudges = input.maxNudges ?? 2;
  if (input.nudgeCount >= maxNudges) return { block: false };
  if (!input.visitedRealHttpPage) return { block: false };
  if (input.hitRealBlocker || input.userConfirmedDenial) return { block: false };
  if (isEducationalAuthQuestion(input.objective)) return { block: false };

  const isManualTutorial = looksLikeManualInstructionDelegation(input.summaryText);
  const reportsBlocker = isRealExternalBlockerReported(input.summaryText);
  if (reportsBlocker && input.didInteractiveActionThisRun) {
    return { block: false };
  }

  const suggested = findNextExecutableActionElement(input.interactiveElements, input.objective);
  const isActionGoal = hasPlatformActionObjective(input.objective);

  if (isManualTutorial && (suggested || !input.didInteractiveActionThisRun)) {
    const label = suggested ? getElementLabel(suggested).slice(0, 60) : '';
    const reason = suggested
      ? `MODO EXECUTOR ATIVO — PROIBIDO devolver instruções manuais para o utilizador clicar. Já abriste a página e existe o botão real #${suggested.id} ("${label}"). Chama AGORA click_element com element_id="${suggested.id}" (ou request_user_confirmation se for criação de conta, credencial, chave secreta ou pagamento). Só pára se surgir um bloqueio externo real (CAPTCHA, 2FA/SMS, password em falta ou consentimento OAuth).`
      : `MODO EXECUTOR ATIVO — PROIBIDO devolver listas de passos manuais para o utilizador fazer no navegador. Usa get_current_page, click_element, type_text ou request_user_confirmation para executar o próximo passo real diretamente na aba ativa. Só explica ao utilizador o que falta SE já tiveres tentado clicar e encontrado um bloqueio externo real (CAPTCHA, 2FA, password ou consentimento OAuth).`;
    return { block: true, reason, suggestedElement: suggested || undefined };
  }

  if (isActionGoal && !input.didInteractiveActionThisRun && suggested && !reportsBlocker) {
    const label = getElementLabel(suggested).slice(0, 60);
    return {
      block: true,
      suggestedElement: suggested,
      reason: `Ainda não executaste nenhum clique real após abrir a página. Para cumprir "${input.objective.slice(0, 80)}" como Executor, chama agora click_element em #${suggested.id} ("${label}") (ou pede confirmação no ecrã com request_user_confirmation se for ação sensível) antes de concluir.`,
    };
  }

  return { block: false };
}
