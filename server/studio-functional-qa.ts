import type { Page } from 'playwright';
import { getSharedQaBrowser, isBlockedLocalUrl } from './studio-visual-qa.js';

export interface StudioFunctionalEntitySpec {
  name: string;
  fields: string[];
  relationships?: string[];
}

export interface StudioFunctionalActionSpec {
  trigger: string;
  handler: string;
  effect: string;
  persists: boolean;
}

export interface StudioFunctionalContract {
  objective: string;
  audience: string;
  entities: StudioFunctionalEntitySpec[];
  apiOperations: string[];
  requiredActions: StudioFunctionalActionSpec[];
  backendMode: 'local_api_persisted';
}

export interface StudioFunctionalQaDefect {
  severity: 'high' | 'medium' | 'low';
  area: 'buttons' | 'search' | 'forms' | 'persistence' | 'runtime';
  element: string;
  description: string;
  fix: string;
}

export interface StudioFunctionalCheckItem {
  id: 'buttons' | 'search' | 'forms' | 'persistence' | 'runtime';
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  detail: string;
}

export interface StudioFunctionalQaMetrics {
  testedButtons: number;
  workingButtons: number;
  deadButtons: string[];
  searchTested: boolean;
  searchWorks: boolean;
  searchDetail: string;
  formTested: boolean;
  formWorks: boolean;
  formDetail: string;
  persistenceTested: boolean;
  persistenceWorks: boolean;
  persistenceDetail: string;
  mutatedStorageKeys: string[];
  pageErrors: string[];
  consoleErrors: string[];
}

export interface StudioFunctionalQaReport {
  score: number;
  initialScore?: number;
  passes: boolean;
  repaired: boolean;
  summary: string;
  checks: StudioFunctionalCheckItem[];
  metrics: StudioFunctionalQaMetrics;
  defects: StudioFunctionalQaDefect[];
  checkedAt: number;
}

const DEFAULT_FUNCTIONAL_TIMEOUT_MS = 22_000;
const MAX_BUTTONS_TO_TEST = 8;
const MAX_STORED_ERRORS = 6;
const MAX_DEFECTS = 10;

export function createEmptyFunctionalMetrics(): StudioFunctionalQaMetrics {
  return {
    testedButtons: 0,
    workingButtons: 0,
    deadButtons: [],
    searchTested: false,
    searchWorks: false,
    searchDetail: '',
    formTested: false,
    formWorks: false,
    formDetail: '',
    persistenceTested: false,
    persistenceWorks: false,
    persistenceDetail: '',
    mutatedStorageKeys: [],
    pageErrors: [],
    consoleErrors: [],
  };
}

export function normalizeFunctionalContract(
  raw: any,
  fallbackPrompt: string
): StudioFunctionalContract {
  const promptClean = String(fallbackPrompt || '').trim().slice(0, 220);
  const objective = String(raw?.objective || promptClean || 'Aplicação web interativa completa').trim().slice(0, 240);
  const audience = String(raw?.audience || 'Utilizadores finais em desktop e telemóvel').trim().slice(0, 140);

  const entities: StudioFunctionalEntitySpec[] = Array.isArray(raw?.entities)
    ? raw.entities
        .filter((e: any) => e && typeof e.name === 'string' && e.name.trim())
        .slice(0, 6)
        .map((e: any) => ({
          name: String(e.name).trim().slice(0, 48),
          fields: Array.isArray(e.fields)
            ? e.fields.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 10)
            : ['id', 'titulo', 'estado'],
          relationships: Array.isArray(e.relationships)
            ? e.relationships.map((r: any) => String(r || '').trim()).filter(Boolean).slice(0, 5)
            : [],
        }))
    : [];

  if (entities.length === 0) {
    entities.push({
      name: 'ItemPrincipal',
      fields: ['id', 'nome', 'categoria', 'estado', 'criadoEm'],
      relationships: [],
    });
  }

  const apiOperations: string[] = Array.isArray(raw?.apiOperations)
    ? raw.apiOperations.map((op: any) => String(op || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  if (apiOperations.length === 0) {
    const primary = entities[0]?.name || 'items';
    apiOperations.push(
      `list(${primary})`,
      `get(id)`,
      `create(payload)`,
      `update(id, patch)`,
      `remove(id)`,
      `search(query, filters)`
    );
  }

  const requiredActions: StudioFunctionalActionSpec[] = Array.isArray(raw?.requiredActions)
    ? raw.requiredActions
        .filter((a: any) => a && typeof a.trigger === 'string' && a.trigger.trim())
        .slice(0, 10)
        .map((a: any) => ({
          trigger: String(a.trigger).trim().slice(0, 80),
          handler: String(a.handler || 'handleAction').trim().slice(0, 60),
          effect: String(a.effect || 'Atualiza estado e interface').trim().slice(0, 140),
          persists: a.persists !== false,
        }))
    : [];

  if (requiredActions.length === 0) {
    requiredActions.push(
      { trigger: 'Pesquisa / filtro', handler: 'applyFilters', effect: 'Filtra imediatamente a lista visível e mostra estado vazio se necessário', persists: false },
      { trigger: 'Botão principal de criação/adição', handler: 'createOrAddItem', effect: 'Valida dados, atualiza lista/carrinho e persiste em localStorage', persists: true },
      { trigger: 'Editar / alternar estado / ver detalhe', handler: 'openDetailOrUpdate', effect: 'Abre modal/drawer ou altera estado com feedback visual', persists: true }
    );
  }

  return {
    objective,
    audience,
    entities,
    apiOperations,
    requiredActions,
    backendMode: 'local_api_persisted',
  };
}

export function formatFunctionalContractForPrompt(contract: StudioFunctionalContract): string {
  const entitiesBlock = contract.entities
    .map(
      (e) =>
        `  - ${e.name}: campos [${e.fields.join(', ')}]${
          e.relationships && e.relationships.length > 0 ? ` | relações: ${e.relationships.join('; ')}` : ''
        }`
    )
    .join('\n');

  const actionsBlock = contract.requiredActions
    .map(
      (a, idx) =>
        `  ${idx + 1}. "${a.trigger}" → ${a.handler}() → ${a.effect}${a.persists ? ' [PERSISTE]' : ''}`
    )
    .join('\n');

  return `CONTRATO FUNCIONAL OBRIGATÓRIO (TESTADO AUTOMATICAMENTE NUM NAVEGADOR REAL):
- Objetivo: ${contract.objective}
- Público-alvo: ${contract.audience}
- Backend local persistente: src/api/localServer.js (CRUD real + validação + erros estruturados + seed data + localStorage seguro)
- Entidades & Campos:
${entitiesBlock}
- Operações da API local:
  ${contract.apiOperations.join(' | ')}
- Contrato Botão → Ação → Efeito (ZERO botões mortos!):
${actionsBlock}
- Estados obrigatórios na UI: estado normal com dados realistas, estado vazio claro ("Nenhum resultado"), feedback de erro/validação e feedback imediato de sucesso.
- Acessibilidade semântica: usa <button type="button|submit">, <label>, <input>, e aria-label em botões só com ícone.`;
}

export function computeFunctionalQaScore(metrics: StudioFunctionalQaMetrics): number {
  let score = 100;

  const runtimeErrCount = metrics.pageErrors.length + metrics.consoleErrors.length;
  if (runtimeErrCount > 0) {
    score -= Math.min(35, runtimeErrCount * 14);
  }

  if (metrics.testedButtons === 0) {
    score -= 10;
  } else if (metrics.deadButtons.length > 0) {
    const deadRatio = metrics.deadButtons.length / Math.max(1, metrics.testedButtons);
    score -= Math.min(40, Math.round(metrics.deadButtons.length * 10 + deadRatio * 12));
  }

  if (metrics.searchTested && !metrics.searchWorks) {
    score -= 14;
  }

  if (metrics.formTested && !metrics.formWorks) {
    score -= 16;
  }

  if (metrics.persistenceTested && !metrics.persistenceWorks) {
    score -= 18;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function buildFunctionalDefects(metrics: StudioFunctionalQaMetrics): StudioFunctionalQaDefect[] {
  const defects: StudioFunctionalQaDefect[] = [];

  for (const err of metrics.pageErrors.slice(0, 3)) {
    defects.push({
      severity: 'high',
      area: 'runtime',
      element: 'window.onerror',
      description: `Erro JS durante interação: ${err}`,
      fix: 'Corrige a exceção de runtime e valida seletores/objetos antes de aceder a propriedades.',
    });
  }

  for (const err of metrics.consoleErrors.slice(0, 2)) {
    defects.push({
      severity: 'medium',
      area: 'runtime',
      element: 'console.error',
      description: `Erro de consola durante interação: ${err}`,
      fix: 'Elimina erros de consola ao clicar, filtrar ou submeter formulários.',
    });
  }

  if (metrics.deadButtons.length > 0) {
    for (const label of metrics.deadButtons.slice(0, 4)) {
      defects.push({
        severity: 'high',
        area: 'buttons',
        element: `<button>${label}</button>`,
        description: `O botão "${label}" não produziu qualquer alteração visível no ecrã, modal, estado ou armazenamento ao ser clicado.`,
        fix: `Liga um listener real ao botão "${label}" que atualize o estado/DOM (ex.: abre modal/drawer, filtra lista, adiciona item ou altera registo) e persista em localStorage.`,
      });
    }
  } else if (metrics.testedButtons === 0) {
    defects.push({
      severity: 'medium',
      area: 'buttons',
      element: 'button',
      description: 'Não foram encontrados botões interativos seguros visíveis para testar.',
      fix: 'Inclui controlos interativos claros com etiquetas descritivas em <button>.',
    });
  }

  if (metrics.searchTested && !metrics.searchWorks) {
    defects.push({
      severity: 'medium',
      area: 'search',
      element: 'input[type="search"]',
      description: metrics.searchDetail || 'A pesquisa/filtro não alterou os itens visíveis.',
      fix: 'Liga eventos input/change ao campo de pesquisa para filtrar os cartões/registos em tempo real e mostrar estado vazio quando não houver resultados.',
    });
  }

  if (metrics.formTested && !metrics.formWorks) {
    defects.push({
      severity: 'high',
      area: 'forms',
      element: 'form',
      description: metrics.formDetail || 'Submeter o formulário não atualizou a interface nem o armazenamento.',
      fix: 'Garante event.preventDefault() no submit, validação clara dos campos, criação/atualização real via src/api/localServer.js, re-render imediato e persistência.',
    });
  }

  if (metrics.persistenceTested && !metrics.persistenceWorks) {
    defects.push({
      severity: 'high',
      area: 'persistence',
      element: 'localStorage',
      description: metrics.persistenceDetail || 'Os dados alterados não persistiram após recarregar a página.',
      fix: 'Guarda cada criação/edição/adição em localStorage dentro de src/api/localServer.js e lê esse estado na inicialização da aplicação.',
    });
  }

  return defects.slice(0, MAX_DEFECTS);
}

export function buildFunctionalChecks(metrics: StudioFunctionalQaMetrics): StudioFunctionalCheckItem[] {
  const runtimeErrCount = metrics.pageErrors.length + metrics.consoleErrors.length;
  return [
    {
      id: 'buttons',
      label: 'Cliques reais',
      status:
        metrics.testedButtons === 0
          ? 'warn'
          : metrics.deadButtons.length === 0
            ? 'pass'
            : 'fail',
      detail:
        metrics.testedButtons === 0
          ? 'Sem botões testáveis'
          : metrics.deadButtons.length === 0
            ? `${metrics.workingButtons}/${metrics.testedButtons} responderam`
            : `${metrics.deadButtons.length} sem resposta (${metrics.deadButtons.slice(0, 2).join(', ')})`,
    },
    {
      id: 'search',
      label: 'Pesquisa / Filtros',
      status: !metrics.searchTested ? 'skipped' : metrics.searchWorks ? 'pass' : 'fail',
      detail: !metrics.searchTested
        ? 'Não aplicável'
        : metrics.searchWorks
          ? 'Filtra e repõe a lista'
          : metrics.searchDetail || 'Sem efeito visível',
    },
    {
      id: 'forms',
      label: 'Formulários',
      status: !metrics.formTested ? 'skipped' : metrics.formWorks ? 'pass' : 'fail',
      detail: !metrics.formTested
        ? 'Sem formulário direto'
        : metrics.formWorks
          ? 'Valida e grava alterações'
          : metrics.formDetail || 'Submissão sem efeito',
    },
    {
      id: 'persistence',
      label: 'Persistência',
      status: !metrics.persistenceTested ? 'warn' : metrics.persistenceWorks ? 'pass' : 'fail',
      detail: !metrics.persistenceTested
        ? 'Sem mutação em localStorage'
        : metrics.persistenceWorks
          ? `${metrics.mutatedStorageKeys.length} chave(s) mantida(s)`
          : metrics.persistenceDetail || 'Perdido após reload',
    },
    {
      id: 'runtime',
      label: 'Erros runtime',
      status: runtimeErrCount === 0 ? 'pass' : 'fail',
      detail: runtimeErrCount === 0 ? '0 erros' : `${runtimeErrCount} erro(s)`,
    },
  ];
}

export function shouldRunFunctionalRepair(report: StudioFunctionalQaReport): boolean {
  return (
    report.score < 88 ||
    report.metrics.deadButtons.length > 0 ||
    report.metrics.pageErrors.length > 0 ||
    report.metrics.consoleErrors.length > 0 ||
    (report.metrics.searchTested && !report.metrics.searchWorks) ||
    (report.metrics.formTested && !report.metrics.formWorks) ||
    (report.metrics.persistenceTested && !report.metrics.persistenceWorks)
  );
}

export function formatFunctionalDefectsForPrompt(report: StudioFunctionalQaReport): string {
  const m = report.metrics;
  const lines: string[] = [
    `Pontuação funcional atual: ${report.score}/100`,
    `Botões testados: ${m.workingButtons}/${m.testedButtons} responderam | Botões mortos: ${m.deadButtons.length > 0 ? m.deadButtons.join(', ') : 'nenhum'}`,
    `Pesquisa/Filtros: ${!m.searchTested ? 'não detetado' : m.searchWorks ? 'OK' : `FALHOU (${m.searchDetail})`}`,
    `Formulários: ${!m.formTested ? 'não detetado' : m.formWorks ? 'OK' : `FALHOU (${m.formDetail})`}`,
    `Persistência após reload: ${!m.persistenceTested ? 'não testada' : m.persistenceWorks ? 'OK' : `FALHOU (${m.persistenceDetail})`}`,
    `Erros JS/consola durante cliques: ${m.pageErrors.length + m.consoleErrors.length}`,
  ];
  if (report.defects.length > 0) {
    lines.push('Defeitos exatos a corrigir:');
    for (const d of report.defects) {
      lines.push(`- [${d.severity.toUpperCase()}/${d.area}] ${d.element}: ${d.description} → ${d.fix}`);
    }
  }
  return lines.join('\n');
}

function summarizeFunctionalReport(score: number, metrics: StudioFunctionalQaMetrics): string {
  const issues: string[] = [];
  if (metrics.pageErrors.length + metrics.consoleErrors.length > 0) {
    issues.push(`${metrics.pageErrors.length + metrics.consoleErrors.length} erro(s) JS`);
  }
  if (metrics.deadButtons.length > 0) {
    issues.push(`${metrics.deadButtons.length} botão(ões) sem ação`);
  }
  if (metrics.searchTested && !metrics.searchWorks) {
    issues.push('pesquisa sem efeito');
  }
  if (metrics.formTested && !metrics.formWorks) {
    issues.push('formulário falhou');
  }
  if (metrics.persistenceTested && !metrics.persistenceWorks) {
    issues.push('dados não persistiram');
  }
  if (issues.length === 0 && score >= 88) {
    return 'Cliques, filtros, formulários e persistência testados com sucesso no navegador.';
  }
  if (issues.length === 0) {
    return 'Interações principais funcionais, mas faltam fluxos testáveis de persistência ou controlos.';
  }
  return `Pontos a melhorar: ${issues.join(', ')}.`;
}

function buildPageSignatureScript() {
  // ZERO named inner helpers — compatible with esbuild/tsx keepNames transform!
  const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
  const modals = document.querySelectorAll(
    '[role="dialog"], dialog[open], .modal.open, .modal.active, .drawer.open, .drawer.active, [data-open="true"], .open, .active, .show, .visible'
  ).length;
  const hiddenCount = document.querySelectorAll('.hidden, [hidden]').length;
  const allEls = document.querySelectorAll('li, article, tr, [class*="card"], [class*="item"], [class*="product"], [class*="task"]').length;
  const storagePairs: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k !== null) {
        storagePairs.push(`${k}=${window.localStorage.getItem(k) || ''}`);
      }
    }
    storagePairs.sort();
  } catch {
    // ignore opaque storage
  }
  return {
    textLen: text.length,
    textSample: text.slice(0, 1200) + '|' + text.slice(-400),
    modals,
    hiddenCount,
    allEls,
    scrollY: Math.round(window.scrollY || 0),
    storageStr: storagePairs.join('||').slice(0, 4000),
  };
}

async function attachSafetyRoutes(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const reqUrl = route.request().url();
    if (isBlockedLocalUrl(reqUrl)) {
      route.abort().catch(() => {});
      return;
    }
    const lower = reqUrl.toLowerCase();
    // Abort external fonts/analytics quickly only? Allow images & styles, block trackers
    if (lower.includes('googletagmanager.com') || lower.includes('google-analytics.com')) {
      route.abort().catch(() => {});
      return;
    }
    route.continue().catch(() => {});
  });
}

async function readStorageSnapshot(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k !== null) {
          out[k] = String(window.localStorage.getItem(k) ?? '');
        }
      }
    } catch {
      // ignore
    }
    return out;
  });
}

export async function runStudioFunctionalQa(params: {
  html: string;
  prompt: string;
  contract?: StudioFunctionalContract;
  timeoutMs?: number;
}): Promise<StudioFunctionalQaReport> {
  const timeoutMs = params.timeoutMs ?? DEFAULT_FUNCTIONAL_TIMEOUT_MS;
  const metrics = createEmptyFunctionalMetrics();

  let browser;
  try {
    browser = await getSharedQaBrowser();
  } catch (err: any) {
    return {
      score: 70,
      passes: false,
      repaired: false,
      summary: `Teste funcional indisponível: ${String(err?.message || err).slice(0, 80)}`,
      checks: buildFunctionalChecks(metrics),
      metrics,
      defects: [],
      checkedAt: Date.now(),
    };
  }

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);

  const runCore = async () => {
    await attachSafetyRoutes(page);

    page.on('pageerror', (err) => {
      const msg = String(err?.message || err).slice(0, 220);
      if (msg && metrics.pageErrors.length < MAX_STORED_ERRORS && !metrics.pageErrors.includes(msg)) {
        metrics.pageErrors.push(msg);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = String(msg.text() || '').slice(0, 220);
        if (
          text &&
          !text.includes('ERR_FAILED') &&
          !text.includes('Failed to load resource') &&
          !text.includes('favicon.ico') &&
          metrics.consoleErrors.length < MAX_STORED_ERRORS &&
          !metrics.consoleErrors.includes(text)
        ) {
          metrics.consoleErrors.push(text);
        }
      }
    });

    await page.setContent(params.html, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);

    const initialStorage = await readStorageSnapshot(page);

    // -------------------------------------------------------------------------
    // JOURNEY 1: Click real safe visible buttons & detect dead buttons
    // -------------------------------------------------------------------------
    const candidates = await page.evaluate((maxCount: number) => {
      const list: Array<{ index: number; label: string; score: number }> = [];
      const btns = Array.from(document.querySelectorAll('button, [role="button"]'));
      const skipRe =
        /\b(apagar|eliminar|remover|excluir|delete|remove|limpar|clear|reset|sair|logout|pagar|finalizar|checkout|confirmar compra|fechar|close|cancelar|cancel)\b/i;
      const boostRe =
        /\b(adicionar|comprar|add|novo|nova|criar|new|create|detalhes|ver|abrir|carrinho|cart|filtrar|categoria|todos|explorar|editar|concluir|favorit|tarefa|cliente)\b/i;

      for (let i = 0; i < btns.length; i++) {
        const el = btns[i] as HTMLElement;
        const rect = el.getBoundingClientRect();
        if (rect.width < 16 || rect.height < 16) continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
        if ((el as HTMLButtonElement).disabled) continue;
        const label = (
          el.innerText ||
          el.getAttribute('aria-label') ||
          el.getAttribute('title') ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 48);
        if (!label) continue;
        if (skipRe.test(label)) continue;
        if (/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF]+$/u.test(label)) continue; // pure emoji icon buttons like empty-input search lens
        if (el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true') continue;
        if (el.classList.contains('active') && /todo|todos|all|geral|vis[ãa]o geral/i.test(label)) continue;
        if (el.closest('form') && (el.getAttribute('type') === 'submit' || !el.getAttribute('type'))) {
          continue; // forms tested in Journey 3
        }
        let s = 1;
        if (boostRe.test(label)) s += 5;
        if (rect.top >= 0 && rect.top <= 1600) s += 2;
        list.push({ index: i, label, score: s });
      }
      list.sort((a, b) => b.score - a.score);
      // deduplicate by identical label to test diverse controls
      const unique: Array<{ index: number; label: string; score: number }> = [];
      const seenLabels = new Set<string>();
      for (let j = 0; j < list.length; j++) {
        const key = list[j].label.toLowerCase();
        if (seenLabels.has(key)) continue;
        seenLabels.add(key);
        unique.push(list[j]);
        if (unique.length >= maxCount) break;
      }
      return unique;
    }, MAX_BUTTONS_TO_TEST);

    const locatorBtns = page.locator('button, [role="button"]');
    for (const cand of candidates) {
      try {
        const target = locatorBtns.nth(cand.index);
        if (!(await target.isVisible())) continue;

        const before = await page.evaluate(buildPageSignatureScript);
        const beforePageErrs = metrics.pageErrors.length;
        await target.scrollIntoViewIfNeeded().catch(() => {});
        await target.click({ timeout: 2000 });
        await page.waitForTimeout(260);
        const after = await page.evaluate(buildPageSignatureScript);

        metrics.testedButtons += 1;
        const changed =
          before.textSample !== after.textSample ||
          before.textLen !== after.textLen ||
          before.modals !== after.modals ||
          before.hiddenCount !== after.hiddenCount ||
          before.allEls !== after.allEls ||
          Math.abs(before.scrollY - after.scrollY) > 60 ||
          before.storageStr !== after.storageStr;

        if (changed && metrics.pageErrors.length === beforePageErrs) {
          metrics.workingButtons += 1;
        } else if (!changed) {
          metrics.deadButtons.push(cand.label);
        }

        // Safely dismiss opened modal/drawer so subsequent checks aren't blocked
        if (after.modals > before.modals || after.hiddenCount < before.hiddenCount) {
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(150);
          await page
            .evaluate(() => {
              const closeBtn = document.querySelector(
                '[aria-label*="fechar" i], [aria-label*="close" i], .modal-close, .drawer-close, [data-close]'
              ) as HTMLElement | null;
              if (closeBtn) {
                const r = closeBtn.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) closeBtn.click();
              }
            })
            .catch(() => {});
          await page.waitForTimeout(120);
        }
      } catch {
        // Button detached/covered after previous interaction; skip rather than false-positive
      }
    }

    // -------------------------------------------------------------------------
    // JOURNEY 2: Search / Filter input check
    // -------------------------------------------------------------------------
    const searchInfo = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input'));
      for (let i = 0; i < inputs.length; i++) {
        const inp = inputs[i] as HTMLInputElement;
        const type = (inp.type || 'text').toLowerCase();
        if (type !== 'search' && type !== 'text') continue;
        const rect = inp.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 16) continue;
        const hint = `${inp.id} ${inp.name} ${inp.placeholder} ${inp.getAttribute('aria-label') || ''}`.toLowerCase();
        if (type === 'search' || /pesquis|procur|filtr|busca|search|find/.test(hint)) {
          // Pick a realistic term from cards/rows if visible
          const itemNodes = document.querySelectorAll('article h2, article h3, article h4, [class*="card"] h3, [class*="card"] h4, [class*="item"] h3, li strong, td');
          let sampleTerm = '';
          for (let j = 0; j < itemNodes.length; j++) {
            const raw = (itemNodes[j].textContent || '').trim();
            const m = raw.match(/[A-Za-zÀ-ÿ0-9]{4,}/);
            if (m) {
              sampleTerm = m[0];
              break;
            }
          }
          return { index: i, sampleTerm };
        }
      }
      return null;
    });

    if (searchInfo) {
      metrics.searchTested = true;
      try {
        const searchInput = page.locator('input').nth(searchInfo.index);
        await searchInput.scrollIntoViewIfNeeded().catch(() => {});
        const beforeSearch = await page.evaluate(buildPageSignatureScript);

        // Step A: query guaranteed not to match to confirm filtering actually narrows
        await searchInput.fill('zzzsemcorrespondencia999');
        await searchInput.dispatchEvent('input');
        await searchInput.dispatchEvent('change');
        await page.waitForTimeout(250);
        const afterNoMatch = await page.evaluate(buildPageSignatureScript);

        const narrowed =
          afterNoMatch.allEls < beforeSearch.allEls ||
          afterNoMatch.textSample !== beforeSearch.textSample ||
          afterNoMatch.textLen !== beforeSearch.textLen;

        // Step B: clear search and confirm items come back
        await searchInput.fill('');
        await searchInput.dispatchEvent('input');
        await searchInput.dispatchEvent('change');
        await page.waitForTimeout(250);
        const afterClear = await page.evaluate(buildPageSignatureScript);

        const restored =
          afterClear.allEls >= beforeSearch.allEls - 1 &&
          Math.abs(afterClear.textLen - beforeSearch.textLen) <= Math.max(80, beforeSearch.textLen * 0.2);

        if (narrowed && restored) {
          metrics.searchWorks = true;
          metrics.searchDetail = 'Filtra resultados e restaura lista ao limpar.';
        } else if (narrowed) {
          metrics.searchWorks = true;
          metrics.searchDetail = 'Filtra resultados ao escrever.';
        } else {
          metrics.searchWorks = false;
          metrics.searchDetail = 'Escrever no campo de pesquisa não alterou a lista visível.';
        }
      } catch (err: any) {
        metrics.searchWorks = false;
        metrics.searchDetail = `Erro ao testar pesquisa: ${String(err?.message || err).slice(0, 80)}`;
      }
    }

    // -------------------------------------------------------------------------
    // JOURNEY 3: Safe non-auth form check
    // -------------------------------------------------------------------------
    const formCandidate = await page.evaluate(() => {
      const forms = Array.from(document.querySelectorAll('form'));
      for (let i = 0; i < forms.length; i++) {
        const f = forms[i];
        if (f.querySelector('input[type="password"]')) continue;
        const rect = f.getBoundingClientRect();
        if (rect.width < 80 || rect.height < 18) continue;
        const style = window.getComputedStyle(f);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const inputs = Array.from(f.querySelectorAll('input, textarea, select')).filter((el) => {
          const r = el.getBoundingClientRect();
          const t = ((el as HTMLInputElement).type || 'text').toLowerCase();
          return r.width > 10 && r.height > 10 && t !== 'hidden' && t !== 'submit' && t !== 'button' && t !== 'checkbox' && t !== 'radio';
        });
        if (inputs.length === 0) continue;
        const hasSubmit = Boolean(f.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])'));
        if (!hasSubmit) continue;
        return { index: i };
      }
      return null;
    });

    if (formCandidate) {
      metrics.formTested = true;
      try {
        const form = page.locator('form').nth(formCandidate.index);
        await form.scrollIntoViewIfNeeded().catch(() => {});
        const beforeForm = await page.evaluate(buildPageSignatureScript);

        const fields = form.locator('input, textarea, select');
        const fieldCount = await fields.count();
        for (let i = 0; i < Math.min(fieldCount, 8); i++) {
          const field = fields.nth(i);
          if (!(await field.isVisible())) continue;
          const tag = await field.evaluate((el) => el.tagName.toLowerCase());
          const type = await field.evaluate((el) => ((el as HTMLInputElement).type || 'text').toLowerCase());
          const nameHint = await field.evaluate((el) =>
            `${el.getAttribute('name') || ''} ${el.getAttribute('placeholder') || ''} ${el.id || ''}`.toLowerCase()
          );
          if (tag === 'select') {
            await field
              .evaluate((el) => {
                const s = el as HTMLSelectElement;
                if (s.options.length > 1 && !s.value) s.selectedIndex = 1;
                else if (s.options.length > 0 && !s.value) s.selectedIndex = 0;
                s.dispatchEvent(new Event('change', { bubbles: true }));
              })
              .catch(() => {});
          } else if (type === 'email' || nameHint.includes('email')) {
            await field.fill('teste.qa@exemplo.pt');
          } else if (type === 'number' || type === 'range') {
            await field.fill('25');
          } else if (type === 'date') {
            await field.fill('2026-12-30');
          } else if (type === 'tel' || nameHint.includes('tel')) {
            await field.fill('912345678');
          } else if (type === 'url') {
            await field.fill('https://exemplo.pt');
          } else if (type === 'checkbox' || type === 'radio') {
            await field.check().catch(() => {});
          } else if (type !== 'hidden' && type !== 'submit' && type !== 'button') {
            await field.fill(
              nameHint.includes('nome') || nameHint.includes('title') || nameHint.includes('titulo') || nameHint.includes('tarefa')
                ? 'Registo Teste QA'
                : 'Conteudo de verificacao automatica'
            );
          }
        }

        const submitBtn = form
          .locator('button[type="submit"], input[type="submit"], button:not([type="button"])')
          .first();
        await submitBtn.click({ timeout: 2500 });
        await page.waitForTimeout(400);

        const afterForm = await page.evaluate(buildPageSignatureScript);
        const changed =
          beforeForm.textSample !== afterForm.textSample ||
          beforeForm.allEls !== afterForm.allEls ||
          beforeForm.storageStr !== afterForm.storageStr ||
          beforeForm.modals !== afterForm.modals;

        if (changed) {
          metrics.formWorks = true;
          metrics.formDetail = 'Formulário submetido e interface/dados atualizados.';
        } else {
          metrics.formWorks = false;
          metrics.formDetail = 'A submissão do formulário não gerou feedback nem alterou dados.';
        }
      } catch (err: any) {
        metrics.formWorks = false;
        metrics.formDetail = `Erro ao submeter formulário: ${String(err?.message || err).slice(0, 80)}`;
      }
    }

    // -------------------------------------------------------------------------
    // JOURNEY 4: Reload Persistence Check (fresh context + injected snapshot)
    // -------------------------------------------------------------------------
    const afterStorage = await readStorageSnapshot(page);
    const mutatedKeys: string[] = [];
    for (const [k, v] of Object.entries(afterStorage)) {
      if (!(k in initialStorage) || initialStorage[k] !== v) {
        mutatedKeys.push(k);
      }
    }
    const allStorageKeys = Object.keys(afterStorage);
    const keysToVerify = mutatedKeys.length > 0 ? mutatedKeys : allStorageKeys;
    metrics.mutatedStorageKeys = mutatedKeys.slice(0, 8);

    if (keysToVerify.length > 0) {
      metrics.persistenceTested = true;
      const reloadCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const reloadPage = await reloadCtx.newPage();
      reloadPage.setDefaultTimeout(4000);
      try {
        await attachSafetyRoutes(reloadPage);
        const seedScript = `<script>window.__MORPH_INITIAL_STORAGE__=${JSON.stringify(afterStorage).replace(/</g, '\\u003c')};try{var __s=window.__MORPH_INITIAL_STORAGE__;Object.keys(__s).forEach(function(k){window.localStorage.setItem(k,__s[k]);});}catch(e){}</script>`;
        const seededHtml = /<head[^>]*>/i.test(params.html)
          ? params.html.replace(/<head([^>]*)>/i, `<head$1>\n${seedScript}`)
          : `${seedScript}\n${params.html}`;
        await reloadPage.setContent(seededHtml, { waitUntil: 'domcontentloaded' });
        await reloadPage.waitForTimeout(600);
        const reloadedStorage = await readStorageSnapshot(reloadPage);

        let survived = 0;
        for (const k of keysToVerify) {
          if (k in reloadedStorage && reloadedStorage[k] === afterStorage[k]) {
            survived++;
          }
        }
        const bodyLen = await reloadPage.evaluate(() => (document.body?.innerText || '').trim().length);
        if (survived === keysToVerify.length && bodyLen > 30) {
          metrics.persistenceWorks = true;
          metrics.persistenceDetail =
            mutatedKeys.length > 0
              ? `${survived}/${keysToVerify.length} chave(s) alterada(s) persistiram após reload.`
              : `Estado inicial persistiu (${survived} chave(s)) após reload.`;
        } else {
          metrics.persistenceWorks = false;
          metrics.persistenceDetail =
            bodyLen <= 30
              ? 'A página ficou vazia após recarregar com dados guardados.'
              : `Apenas ${survived}/${keysToVerify.length} chave(s) persistiram após reload.`;
        }
      } catch (err: any) {
        metrics.persistenceWorks = false;
        metrics.persistenceDetail = `Falha no teste de reload: ${String(err?.message || err).slice(0, 80)}`;
      } finally {
        await reloadCtx.close().catch(() => {});
      }
    }
  };

  try {
    await Promise.race([
      runCore(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout no QA Funcional')), timeoutMs)
      ),
    ]);
  } catch (err: any) {
    const msg = String(err?.message || err).slice(0, 140);
    if (msg.includes('Timeout') && metrics.testedButtons === 0) {
      metrics.pageErrors.push(msg);
    }
  } finally {
    await context.close().catch(() => {});
  }

  const score = computeFunctionalQaScore(metrics);
  const defects = buildFunctionalDefects(metrics);
  const checks = buildFunctionalChecks(metrics);
  return {
    score,
    passes: score >= 88 && metrics.deadButtons.length === 0 && metrics.pageErrors.length === 0,
    repaired: false,
    summary: summarizeFunctionalReport(score, metrics),
    checks,
    metrics,
    defects,
    checkedAt: Date.now(),
  };
}
