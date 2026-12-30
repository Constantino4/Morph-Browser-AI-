import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildObjectiveDefectsFromMetrics,
  combineVisualQaScore,
  computeVisualQaMetricsScore,
  createEmptyMetrics,
  formatVisualDefectsForPrompt,
  isBlockedLocalUrl,
  parseVisualCritiqueJson,
  shouldRunVisualPolish,
  type StudioVisualQaReport,
} from './studio-visual-qa.ts';

test('isBlockedLocalUrl blocks private/local SSRF targets and allows safe URLs', () => {
  assert.equal(isBlockedLocalUrl('http://localhost:3000/api/secret'), true);
  assert.equal(isBlockedLocalUrl('http://127.0.0.1:8080'), true);
  assert.equal(isBlockedLocalUrl('http://169.254.169.254/latest/meta-data/'), true);
  assert.equal(isBlockedLocalUrl('http://192.168.1.10/admin'), true);
  assert.equal(isBlockedLocalUrl('http://10.0.0.1/internal'), true);
  assert.equal(isBlockedLocalUrl('http://172.16.5.4/internal'), true);
  assert.equal(isBlockedLocalUrl('file:///etc/passwd'), true);

  assert.equal(isBlockedLocalUrl('data:image/png;base64,iVBORw0KGgo='), false);
  assert.equal(isBlockedLocalUrl('blob:https://example.com/123'), false);
  assert.equal(isBlockedLocalUrl('about:blank'), false);
  assert.equal(isBlockedLocalUrl('https://fonts.googleapis.com/css2?family=Inter'), false);
  assert.equal(isBlockedLocalUrl('https://cdn.example.com/image.jpg'), false);
});

test('computeVisualQaMetricsScore rewards clean pages and penalizes critical defects', () => {
  const clean = createEmptyMetrics();
  clean.bodyTextLength = 600;
  clean.totalImages = 3;
  clean.buttonCount = 4;
  clean.sectionCount = 5;
  assert.equal(computeVisualQaMetricsScore(clean), 100);

  const broken = createEmptyMetrics();
  broken.bodyTextLength = 300;
  broken.pageErrors = ['ReferenceError: foo is not defined'];
  broken.brokenImages = 2;
  broken.totalImages = 3;
  broken.mobileOverflow = true;
  broken.mobileOverflowPx = 120;
  const brokenScore = computeVisualQaMetricsScore(broken);
  assert.ok(brokenScore < 55, `Expected broken score < 55, got ${brokenScore}`);

  const blank = createEmptyMetrics();
  blank.isBlankPage = true;
  assert.equal(computeVisualQaMetricsScore(blank), 10);
});

test('parseVisualCritiqueJson parses raw JSON, fenced JSON, and rejects malformed output', () => {
  const raw = JSON.stringify({
    score: 88,
    summary: 'Boa hierarquia visual com pequeno ajuste de contraste.',
    defects: [
      {
        severity: 'medium',
        area: 'Hero',
        description: 'Subtítulo com baixo contraste no telemóvel.',
        fix: 'Escurecer a cor do subtítulo para maior legibilidade.',
      },
    ],
  });
  const parsed = parseVisualCritiqueJson(raw);
  assert.ok(parsed);
  assert.equal(parsed.score, 88);
  assert.equal(parsed.defects.length, 1);
  assert.equal(parsed.defects[0].severity, 'medium');

  const fenced = '```json\n{"score": 140, "summary": "Excelente", "defects": []}\n```';
  const parsedFenced = parseVisualCritiqueJson(fenced);
  assert.ok(parsedFenced);
  assert.equal(parsedFenced.score, 100);

  assert.equal(parseVisualCritiqueJson('sem json aqui'), null);
  assert.equal(parseVisualCritiqueJson('{"summary": "falta score"}'), null);
});

test('combineVisualQaScore caps score when runtime or overflow errors remain', () => {
  const withErrors = createEmptyMetrics();
  withErrors.pageErrors = ['TypeError: cannot read properties of null'];
  const capped = combineVisualQaScore(84, 98, withErrors);
  assert.ok(capped <= 72, `Expected capped <= 72, got ${capped}`);

  const withOverflow = createEmptyMetrics();
  withOverflow.mobileOverflow = true;
  withOverflow.mobileOverflowPx = 40;
  const overflowCapped = combineVisualQaScore(88, 95, withOverflow);
  assert.ok(overflowCapped <= 78, `Expected overflowCapped <= 78, got ${overflowCapped}`);

  const clean = createEmptyMetrics();
  clean.bodyTextLength = 500;
  assert.equal(combineVisualQaScore(100, 92, clean), 96);
});

test('shouldRunVisualPolish triggers on low score or high-severity defects and formats prompt cleanly', () => {
  const metrics = createEmptyMetrics();
  metrics.bodyTextLength = 400;
  metrics.mobileOverflow = true;
  metrics.mobileOverflowPx = 95;
  const defects = buildObjectiveDefectsFromMetrics(metrics);

  const report: StudioVisualQaReport = {
    score: 82,
    passes: false,
    desktopChecked: true,
    mobileChecked: true,
    polished: false,
    critiqueUsed: true,
    summary: 'Overflow no telemóvel detetado.',
    metrics,
    defects,
    checkedAt: Date.now(),
  };

  assert.equal(shouldRunVisualPolish(report), true);
  const promptText = formatVisualDefectsForPrompt(report);
  assert.match(promptText, /82\/100/);
  assert.match(promptText, /overflow telemóvel=\+95px/i);
  assert.match(promptText, /Telemóvel \(390×844\)/);

  const cleanMetrics = createEmptyMetrics();
  cleanMetrics.bodyTextLength = 800;
  const cleanReport: StudioVisualQaReport = {
    score: 94,
    passes: true,
    desktopChecked: true,
    mobileChecked: true,
    polished: false,
    critiqueUsed: true,
    summary: 'Pronto para produção.',
    metrics: cleanMetrics,
    defects: [],
    checkedAt: Date.now(),
  };
  assert.equal(shouldRunVisualPolish(cleanReport), false);
});

test('computeVisualQaMetricsScore and defects penalize cartoon SVG placeholders and raw native range sliders', () => {
  const m = createEmptyMetrics();
  m.bodyTextLength = 600;
  m.largeSvgPlaceholders = 2;
  m.rawRangeInputs = 1;
  const score = computeVisualQaMetricsScore(m);
  assert.ok(score <= 70, `Expected SVG/range penalty score <= 70, got ${score}`);
  const defects = buildObjectiveDefectsFromMetrics(m);
  assert.ok(defects.some((d) => /SVG/i.test(d.area) && d.severity === 'high'));
  assert.ok(defects.some((d) => /Controlos nativos/i.test(d.area)));
});

test('computeVisualQaMetricsScore and defects penalize raw buttons, dark header contrast, and duplicate images', () => {
  const m = createEmptyMetrics();
  m.bodyTextLength = 600;
  m.rawButtons = 2;
  m.darkHeaderLowContrast = 1;
  m.duplicateImages = 2;
  const score = computeVisualQaMetricsScore(m);
  assert.ok(score <= 60, `Expected raw button/contrast/duplicate penalty score <= 60, got ${score}`);
  const defects = buildObjectiveDefectsFromMetrics(m);
  assert.ok(defects.some((d) => /Botões sem estilo/i.test(d.area) && d.severity === 'high'));
  assert.ok(defects.some((d) => /Contraste no cabeçalho/i.test(d.area) && d.severity === 'high'));
  assert.ok(defects.some((d) => /Imagens repetidas/i.test(d.area)));

  const r86: StudioVisualQaReport = {
    score: 86,
    passes: true,
    desktopChecked: true,
    mobileChecked: true,
    polished: false,
    critiqueUsed: true,
    summary: 'Bom, mas pode melhorar no Modo Profundo.',
    metrics: createEmptyMetrics(),
    defects: [],
    checkedAt: Date.now(),
  };
  assert.equal(shouldRunVisualPolish(r86), true);
});

