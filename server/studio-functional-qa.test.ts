import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFunctionalChecks,
  buildFunctionalDefects,
  computeFunctionalQaScore,
  createEmptyFunctionalMetrics,
  formatFunctionalContractForPrompt,
  formatFunctionalDefectsForPrompt,
  normalizeFunctionalContract,
  shouldRunFunctionalRepair,
} from './studio-functional-qa.js';

test('normalizeFunctionalContract produces clean defaults when planner omits fields', () => {
  const c = normalizeFunctionalContract(undefined, 'Loja de tecnologia com carrinho');
  assert.equal(c.backendMode, 'local_api_persisted');
  assert.ok(c.entities.length >= 1);
  assert.ok(c.apiOperations.length >= 4);
  assert.ok(c.requiredActions.length >= 2);
  const formatted = formatFunctionalContractForPrompt(c);
  assert.match(formatted, /CONTRATO FUNCIONAL OBRIGATÓRIO/);
  assert.match(formatted, /ZERO botões mortos/);
});

test('computeFunctionalQaScore rewards fully passing interactive apps', () => {
  const m = createEmptyFunctionalMetrics();
  m.testedButtons = 5;
  m.workingButtons = 5;
  m.searchTested = true;
  m.searchWorks = true;
  m.formTested = true;
  m.formWorks = true;
  m.persistenceTested = true;
  m.persistenceWorks = true;
  m.mutatedStorageKeys = ['tasks_v1'];
  assert.equal(computeFunctionalQaScore(m), 100);
  const checks = buildFunctionalChecks(m);
  assert.ok(checks.every((c) => c.status === 'pass'));
});

test('computeFunctionalQaScore penalizes dead buttons, broken search, broken form and reload loss', () => {
  const m = createEmptyFunctionalMetrics();
  m.testedButtons = 4;
  m.workingButtons = 2;
  m.deadButtons = ['Filtrar', 'Detalhes'];
  m.searchTested = true;
  m.searchWorks = false;
  m.searchDetail = 'Sem alteração';
  m.formTested = true;
  m.formWorks = false;
  m.formDetail = 'Não gravou';
  m.persistenceTested = true;
  m.persistenceWorks = false;
  m.pageErrors = ['TypeError: cannot read properties of null'];
  const score = computeFunctionalQaScore(m);
  assert.ok(score < 40, `Expected low score, got ${score}`);
  const defects = buildFunctionalDefects(m);
  assert.ok(defects.some((d) => d.area === 'buttons'));
  assert.ok(defects.some((d) => d.area === 'search'));
  assert.ok(defects.some((d) => d.area === 'forms'));
  assert.ok(defects.some((d) => d.area === 'persistence'));
  assert.ok(defects.some((d) => d.area === 'runtime'));
});

test('shouldRunFunctionalRepair triggers whenever dead buttons or errors exist', () => {
  const m = createEmptyFunctionalMetrics();
  m.testedButtons = 3;
  m.workingButtons = 2;
  m.deadButtons = ['Explorar'];
  const report = {
    score: 86,
    passes: false,
    repaired: false,
    summary: '1 botão sem ação',
    checks: buildFunctionalChecks(m),
    metrics: m,
    defects: buildFunctionalDefects(m),
    checkedAt: Date.now(),
  };
  assert.equal(shouldRunFunctionalRepair(report), true);
  assert.match(formatFunctionalDefectsForPrompt(report), /Explorar/);
});
