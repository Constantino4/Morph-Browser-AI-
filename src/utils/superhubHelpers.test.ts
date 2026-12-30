import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChartSeriesFromDataset,
  buildHubProjectMarkdown,
  computeFinanceSummary,
  filterNavCategories,
  parseTabularText,
  sanitizeMediaPrompt,
  validateHubObjective,
} from './superhubHelpers';
import { SUPERHUB_NAV_CATEGORIES } from '../data/superhubCatalog';
import type { FinanceLedgerEntry, HubOrchestrationPlan } from '../types/superhub';

test('validateHubObjective rejects too-short text and accepts valid goal', () => {
  assert.equal(validateHubObjective('curto').valid, false);
  assert.equal(validateHubObjective('Quero abrir uma loja online de acessórios').valid, true);
});

test('sanitizeMediaPrompt normalizes whitespace and enforces length cap', () => {
  assert.equal(sanitizeMediaPrompt('  cena   cinematográfica\nmoderna '), 'cena cinematográfica moderna');
  assert.equal(sanitizeMediaPrompt('x'.repeat(2000)).length, 1200);
});

test('parseTabularText parses quoted CSV with European decimal and semicolon delimiter', () => {
  const raw = 'Produto;Categoria;Valor\n"Cabo USB-C";Acessórios;"12,50"\n"Capa Pro";Acessórios;25,00\n"Powerbank";Energia;40,00';
  const parsed = parseTabularText(raw, 'Vendas');
  assert.ok(parsed);
  assert.deepEqual(parsed.columns, ['Produto', 'Categoria', 'Valor']);
  assert.deepEqual(parsed.numericColumns, ['Valor']);
  assert.equal(parsed.rows.length, 3);
  const valStats = parsed.columnStats.find((c) => c.column === 'Valor');
  assert.equal(valStats?.sum, 77.5);
  assert.equal(valStats?.max, 40);
});

test('parseTabularText parses JSON arrays and builds grouped chart series', () => {
  const raw = JSON.stringify([
    { regiao: 'Norte', receita: 100 },
    { regiao: 'Sul', receita: 150 },
    { regiao: 'Norte', receita: 50 },
  ]);
  const parsed = parseTabularText(raw, 'Receitas');
  assert.ok(parsed);
  const series = buildChartSeriesFromDataset(parsed, 'regiao', 'receita');
  assert.deepEqual(series, [
    { label: 'Norte', value: 150 },
    { label: 'Sul', value: 150 },
  ]);
});

test('computeFinanceSummary calculates totals, balance, category breakdown and monthly buckets', () => {
  const entries: FinanceLedgerEntry[] = [
    { id: '1', kind: 'income', title: 'Salário', category: 'Salário', amount: 1000, currency: 'EUR', dateIso: '2026-11-05', createdAtMs: 1, updatedAtMs: 1 },
    { id: '2', kind: 'expense', title: 'Renda', category: 'Habitação', amount: 450, currency: 'EUR', dateIso: '2026-11-06', createdAtMs: 2, updatedAtMs: 2 },
    { id: '3', kind: 'expense', title: 'Supermercado', category: 'Alimentação', amount: 150, currency: 'EUR', dateIso: '2026-11-12', createdAtMs: 3, updatedAtMs: 3 },
  ];
  const summary = computeFinanceSummary(entries);
  assert.equal(summary.totalIncome, 1000);
  assert.equal(summary.totalExpense, 600);
  assert.equal(summary.netBalance, 400);
  assert.equal(summary.byCategory[0].name, 'Habitação');
  assert.equal(summary.byMonth.length, 1);
  assert.equal(summary.byMonth[0].net, 400);
});

test('filterNavCategories finds departments by keyword across categories', () => {
  const filtered = filterNavCategories(SUPERHUB_NAV_CATEGORIES, 'jurisdicao');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].items[0].id, 'legal');
});

test('buildHubProjectMarkdown includes objective, attention points, and executed step outputs', () => {
  const plan: HubOrchestrationPlan = {
    id: 'plan_1',
    userObjective: 'Abrir loja online',
    interpretedGoal: 'Lançar e-commerce de acessórios',
    problemSummary: 'Estrutura inicial de fornecedores e marketing.',
    selectedDepartments: ['business_center'],
    humanAttentionPoints: ['Validar custos de importação'],
    status: 'completed',
    createdAtMs: 1,
    updatedAtMs: 2,
    steps: [
      {
        id: 's1',
        order: 1,
        title: 'Plano comercial',
        departmentId: 'business_center',
        rationale: 'Estruturar modelo',
        instruction: 'Criar plano',
        dependsOnIds: [],
        requiresHumanApproval: false,
        enabled: true,
        status: 'completed',
        result: {
          id: 'e1',
          kind: 'agent',
          sourceId: 'business_center',
          sourceName: 'Business Center',
          objective: 'Plano comercial',
          summary: 'Modelo B2C com margem alvo de 35%.',
          sections: [{ heading: 'Canais', content: 'Instagram e loja web própria.' }],
          tables: [],
          comparisons: [],
          sources: [{ title: 'Fonte Teste', url: 'https://example.com' }],
          conclusions: [],
          recommendations: [],
          browserDirective: 'Pesquisar fornecedores',
          createdAtMs: 1,
        },
      },
    ],
  };
  const md = buildHubProjectMarkdown(plan);
  assert.match(md, /Lançar e-commerce de acessórios/);
  assert.match(md, /Validar custos de importação/);
  assert.match(md, /Modelo B2C/);
  assert.match(md, /https:\/\/example\.com/);
});
