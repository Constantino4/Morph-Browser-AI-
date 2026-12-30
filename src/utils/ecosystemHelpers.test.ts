import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReportFromResult,
  chainWorkflowStepPrompt,
  computeRecommendationsForGoals,
  escapeCsvCell,
  formatActiveMemoryContext,
  sanitizeExportFilename,
  serializeReportToCsv,
  validateCustomAgentManifestInput,
} from './ecosystemHelpers';
import { AI_TOOLS_CATALOG, NATIVE_AGENTS, USER_GOALS } from '../data/ecosystemCatalog';
import type { EcosystemExecutionResult } from '../types/ecosystem';

test('catalog contains 8 native agents and 25 real tools across 4 categories', () => {
  assert.equal(NATIVE_AGENTS.length, 8);
  assert.equal(AI_TOOLS_CATALOG.length, 25);
  assert.equal(AI_TOOLS_CATALOG.filter((t) => t.category === 'research_business').length, 8);
  assert.equal(AI_TOOLS_CATALOG.filter((t) => t.category === 'marketing_content').length, 6);
  assert.equal(AI_TOOLS_CATALOG.filter((t) => t.category === 'productivity_work').length, 6);
  assert.equal(AI_TOOLS_CATALOG.filter((t) => t.category === 'education_tech').length, 5);
});

test('sanitizeExportFilename strips accents and invalid chars', () => {
  assert.equal(
    sanitizeExportFilename('Relatório: Análise de Concorrência 2026!', 'PDF'),
    'Relatorio-Analise-de-Concorrencia-2026.pdf'
  );
  assert.equal(sanitizeExportFilename('   ', '.csv'), 'relatorio-morph.csv');
});

test('escapeCsvCell quotes commas, quotes and newlines properly', () => {
  assert.equal(escapeCsvCell('simples'), 'simples');
  assert.equal(escapeCsvCell('a, "b"\nc'), '"a, ""b""\nc"');
});

test('serializeReportToCsv outputs UTF-8 BOM, tables and sources', () => {
  const sampleResult: EcosystemExecutionResult = {
    id: 'exec_1',
    kind: 'agent',
    sourceId: 'business',
    sourceName: 'Business Agent',
    objective: 'Comparar fornecedores de café',
    summary: 'Resumo curto com 2 opções.',
    sections: [{ heading: 'Mercado', content: 'Procura estável.' }],
    tables: [{ title: 'Preços', columns: ['Fornecedor', 'Preço'], rows: [['Alpha', '12,50€']] }],
    comparisons: [{ name: 'Alpha', highlights: ['UE'], pros: ['Rápido'], cons: ['MOQ alto'] }],
    sources: [{ title: 'Fonte Oficial', url: 'https://example.com/cafe' }],
    conclusions: ['Alpha oferece melhor prazo.'],
    recommendations: ['Solicitar amostras.'],
    browserDirective: 'Pesquisar Alpha',
    createdAtMs: 1700000000000,
  };

  const report = buildReportFromResult(sampleResult);
  const csv = serializeReportToCsv(report);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Business Agent'));
  assert.ok(csv.includes('"12,50€"'));
  assert.ok(csv.includes('https://example.com/cafe'));
  assert.ok(csv.includes('Solicitar amostras.'));
});

test('computeRecommendationsForGoals prioritizes matching agents and tools', () => {
  const rec = computeRecommendationsForGoals(['find_remote_work'], USER_GOALS, NATIVE_AGENTS, AI_TOOLS_CATALOG);
  assert.equal(rec.agents[0]?.id, 'freelancer');
  assert.ok(rec.tools.some((t) => t.id === 'job_finder'));
  assert.ok(rec.workflowIds.includes('wf_jobs'));
});

test('formatActiveMemoryContext respects useMemoryInAgents toggle', () => {
  const off = formatActiveMemoryContext(
    {
      selectedGoals: ['study'],
      useMemoryInAgents: false,
      activeAgentIds: ['study'],
      entries: [{ id: '1', label: 'Curso', value: 'Engenharia', category: 'context', active: true, updatedAtMs: 1 }],
      updatedAtMs: 1,
    },
    USER_GOALS
  );
  assert.equal(off, '');

  const on = formatActiveMemoryContext(
    {
      selectedGoals: ['study'],
      useMemoryInAgents: true,
      activeAgentIds: ['study'],
      entries: [
        { id: '1', label: 'Curso', value: 'Engenharia Informática', category: 'context', active: true, updatedAtMs: 1 },
        { id: '2', label: 'Inativo', value: 'Ignorar', category: 'preference', active: false, updatedAtMs: 1 },
      ],
      updatedAtMs: 1,
    },
    USER_GOALS
  );
  assert.ok(on.includes('Engenharia Informática'));
  assert.ok(!on.includes('Ignorar'));
});

test('chainWorkflowStepPrompt includes previous outputs cleanly', () => {
  const chained = chainWorkflowStepPrompt(
    { id: 's2', order: 2, title: 'Comparar', kind: 'tool', targetId: 'price_comparator', instruction: 'Comparar preços' },
    'Embalagens ecológicas',
    [{ title: 'Mapear fornecedores', summary: 'Fornecedor A e Fornecedor B identificados.' }]
  );
  assert.ok(chained.includes('Embalagens ecológicas'));
  assert.ok(chained.includes('Fornecedor A e Fornecedor B'));
});

test('validateCustomAgentManifestInput rejects invalid entries and accepts valid ones', () => {
  assert.equal(
    validateCustomAgentManifestInput({ name: 'AB', category: 'business', objective: 'Objetivo válido', systemInstruction: 'Instruções suficientemente longas.' }).valid,
    false
  );
  assert.equal(
    validateCustomAgentManifestInput({ name: 'Legal Agent', category: 'business', objective: 'Rever contratos comerciais', systemInstruction: 'Analisa cláusulas de risco em contratos comerciais em português.' }).valid,
    true
  );
});
