import type {
  FinanceLedgerEntry,
  HubOrchestrationPlan,
  ParsedTabularDataset,
  SuperHubCategoryDef,
  SuperHubSectionId,
} from '../types/superhub';

export function validateHubObjective(text: string): { valid: boolean; error?: string } {
  const clean = String(text || '').trim();
  if (clean.length < 8) {
    return { valid: false, error: 'Descreva o seu objetivo com pelo menos 8 caracteres para o AI Hub montar o plano.' };
  }
  if (clean.length > 3500) {
    return { valid: false, error: 'O objetivo excede o limite de 3500 caracteres.' };
  }
  return { valid: true };
}

export function sanitizeMediaPrompt(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
}

export function filterNavCategories(
  categories: SuperHubCategoryDef[],
  query: string
): SuperHubCategoryDef[] {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return categories;
  return categories
    .map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.toLowerCase().includes(q))
      ),
    }))
    .filter((cat) => cat.items.length > 0);
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function tryParseNumber(raw: string | number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw ?? '').trim();
  if (!s) return null;
  // Strip currency codes / symbols / spaces
  const cleaned = s.replace(/[€$£¥\s]/g, '').replace(/(?:MZN|EUR|USD|BRL)$/i, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  // Handle European format like 1.234,56 or 123,45
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',') && /,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(/,/g, '');
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function parseTabularText(raw: string, datasetName = 'Conjunto de dados'): ParsedTabularDataset | null {
  const text = String(raw || '').replace(/^\uFEFF/, '').trim();
  if (!text) return null;

  let columns: string[] = [];
  let rowObjects: Array<Record<string, string | number>> = [];

  // Try JSON array first
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const arr: any[] = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.rows)
          ? parsed.rows
          : parsed && Array.isArray(parsed.data)
            ? parsed.data
            : [];
      if (arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null) {
        const keySet = new Set<string>();
        for (const row of arr.slice(0, 500)) {
          if (row && typeof row === 'object') {
            for (const k of Object.keys(row)) keySet.add(k);
          }
        }
        columns = Array.from(keySet).slice(0, 30);
        rowObjects = arr.slice(0, 500).map((row) => {
          const obj: Record<string, string | number> = {};
          for (const col of columns) {
            const v = row?.[col];
            const num = typeof v === 'boolean' ? String(v) : tryParseNumber(v);
            obj[col] = num !== null ? num : String(v ?? '').trim();
          }
          return obj;
        });
      }
    } catch {
      // Fall through to CSV/TSV parser
    }
  }

  // CSV / TSV / semicolon parser
  if (columns.length === 0) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) return null;

    const first = lines[0];
    const counts = {
      '\t': (first.match(/\t/g) || []).length,
      ';': (first.match(/;/g) || []).length,
      ',': (first.match(/,/g) || []).length,
    };
    const delimiter =
      counts['\t'] >= counts[';'] && counts['\t'] >= counts[','] && counts['\t'] > 0
        ? '\t'
        : counts[';'] >= counts[','] && counts[';'] > 0
          ? ';'
          : ',';

    const rawHeaders = splitDelimitedLine(lines[0], delimiter);
    columns = rawHeaders
      .map((h, idx) => (h.trim() ? h.trim().slice(0, 60) : `Coluna ${idx + 1}`))
      .slice(0, 30);
    if (columns.length === 0) return null;

    rowObjects = lines.slice(1, 501).map((line) => {
      const vals = splitDelimitedLine(line, delimiter);
      const obj: Record<string, string | number> = {};
      columns.forEach((col, i) => {
        const cell = vals[i] ?? '';
        const num = tryParseNumber(cell);
        obj[col] = num !== null ? num : cell;
      });
      return obj;
    });
  }

  if (columns.length === 0 || rowObjects.length === 0) return null;

  const numericColumns: string[] = [];
  const columnStats = columns.map((col) => {
    const values = rowObjects.map((r) => r[col]);
    const nonEmpty = values.filter((v) => v !== '' && v !== null && v !== undefined);
    const nums = nonEmpty.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const uniqueCount = new Set(nonEmpty.map((v) => String(v))).size;
    const isNumeric = nonEmpty.length > 0 && nums.length / nonEmpty.length >= 0.7;

    if (isNumeric && nums.length > 0) {
      numericColumns.push(col);
      const sum = nums.reduce((acc, n) => acc + n, 0);
      return {
        column: col,
        isNumeric: true,
        count: nums.length,
        sum: Math.round(sum * 100) / 100,
        avg: Math.round((sum / nums.length) * 100) / 100,
        min: Math.min(...nums),
        max: Math.max(...nums),
        uniqueCount,
      };
    }

    return {
      column: col,
      isNumeric: false,
      count: nonEmpty.length,
      uniqueCount,
    };
  });

  return {
    name: datasetName.slice(0, 80),
    columns,
    numericColumns,
    rows: rowObjects,
    rawRowCount: rowObjects.length,
    columnStats,
  };
}

export function buildChartSeriesFromDataset(
  dataset: ParsedTabularDataset,
  labelColumn: string,
  valueColumn: string,
  maxPoints = 24
): Array<{ label: string; value: number }> {
  if (!labelColumn || !valueColumn) return [];
  const grouped = new Map<string, number>();
  const order: string[] = [];

  for (const row of dataset.rows) {
    const rawLabel = String(row[labelColumn] ?? '').trim() || '—';
    const rawVal = row[valueColumn];
    const num = typeof rawVal === 'number' ? rawVal : tryParseNumber(rawVal);
    if (num === null) continue;
    if (!grouped.has(rawLabel)) {
      grouped.set(rawLabel, 0);
      order.push(rawLabel);
    }
    grouped.set(rawLabel, Math.round(((grouped.get(rawLabel) || 0) + num) * 100) / 100);
  }

  return order.slice(0, maxPoints).map((label) => ({
    label: label.length > 22 ? `${label.slice(0, 20)}…` : label,
    value: grouped.get(label) || 0,
  }));
}

export function computeFinanceSummary(entries: FinanceLedgerEntry[]): {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  byCategory: Array<{ name: string; value: number }>;
  byMonth: Array<{ month: string; income: number; expense: number; net: number }>;
} {
  let totalIncome = 0;
  let totalExpense = 0;
  const expenseCatMap = new Map<string, number>();
  const monthMap = new Map<string, { income: number; expense: number }>();

  for (const entry of entries) {
    const amt = Math.max(0, Number(entry.amount) || 0);
    const month = (entry.dateIso || '').slice(0, 7) || 'Sem data';
    if (!monthMap.has(month)) monthMap.set(month, { income: 0, expense: 0 });
    const bucket = monthMap.get(month)!;

    if (entry.kind === 'income') {
      totalIncome += amt;
      bucket.income += amt;
    } else {
      totalExpense += amt;
      bucket.expense += amt;
      const cat = entry.category || 'Outros';
      expenseCatMap.set(cat, Math.round(((expenseCatMap.get(cat) || 0) + amt) * 100) / 100);
    }
  }

  const byCategory = Array.from(expenseCatMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const byMonth = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      income: Math.round(v.income * 100) / 100,
      expense: Math.round(v.expense * 100) / 100,
      net: Math.round((v.income - v.expense) * 100) / 100,
    }));

  return {
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpense: Math.round(totalExpense * 100) / 100,
    netBalance: Math.round((totalIncome - totalExpense) * 100) / 100,
    byCategory,
    byMonth,
  };
}

export function buildHubProjectMarkdown(plan: HubOrchestrationPlan): string {
  const lines: string[] = [
    `# ${plan.interpretedGoal || plan.userObjective}`,
    '',
    `**Objetivo original:** ${plan.userObjective}`,
    '',
    `## Enquadramento`,
    plan.problemSummary || 'Plano coordenado pelo Morph AI Hub.',
    '',
  ];

  if (plan.humanAttentionPoints.length > 0) {
    lines.push('## Pontos que requerem validação humana');
    for (const pt of plan.humanAttentionPoints) {
      lines.push(`- ${pt}`);
    }
    lines.push('');
  }

  lines.push('## Resultados por departamento');
  for (const step of plan.steps) {
    if (!step.enabled) continue;
    lines.push(`### ${step.order}. ${step.title} (${step.departmentId})`);
    if (step.result) {
      lines.push(step.result.summary);
      lines.push('');
      for (const sec of step.result.sections) {
        lines.push(`#### ${sec.heading}`);
        lines.push(sec.content);
        lines.push('');
      }
      if (step.result.sources.length > 0) {
        lines.push('**Fontes:**');
        for (const s of step.result.sources) {
          lines.push(`- [${s.title || s.url}](${s.url})`);
        }
        lines.push('');
      }
    } else if (step.status === 'skipped') {
      lines.push('_Etapa ignorada pelo utilizador._\n');
    } else if (step.error) {
      lines.push(`_Erro na execução: ${step.error}_\n`);
    } else {
      lines.push(`_Pendente — ${step.instruction}_\n`);
    }
  }

  return lines.join('\n');
}

export function isValidDepartmentId(id: string): id is SuperHubSectionId {
  const allowed = new Set<string>([
    'dashboard',
    'ai_hub',
    'personal',
    'creator',
    'business_center',
    'academy',
    'documents',
    'shopping',
    'travel',
    'developer_studio',
    'website_builder',
    'communication',
    'data_intelligence',
    'voice',
    'vision',
    'translator',
    'meetings',
    'career',
    'finance',
    'health',
    'legal',
    'agents',
    'tools',
    'workspace',
    'tasks',
    'reports',
    'marketplace',
    'workflows',
    'memory',
  ]);
  return allowed.has(id);
}
