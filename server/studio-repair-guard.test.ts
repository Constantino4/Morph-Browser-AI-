import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyStudioFileLayer,
  detectErrorRequiresBackendChange,
  evaluateRepairOutcome,
  filterAllowedRepairPatches,
  isAbbreviatedOrShrunkFile,
  isFatalRuntimeErrorMessage,
} from './studio-repair-guard.js';

test('classifyStudioFileLayer separates protected, backend, and frontend files', () => {
  assert.equal(classifyStudioFileLayer('.morph/protected-features.json'), 'protected');
  assert.equal(classifyStudioFileLayer('src/assets/media.js'), 'protected');
  assert.equal(classifyStudioFileLayer('src/engine/renderer.js', 'game3d'), 'protected');
  assert.equal(classifyStudioFileLayer('src/api/localServer.js'), 'backend');
  assert.equal(classifyStudioFileLayer('src/data/catalog.js'), 'backend');
  assert.equal(classifyStudioFileLayer('src/styles.css'), 'frontend');
  assert.equal(classifyStudioFileLayer('index.html'), 'frontend');
});

test('filterAllowedRepairPatches blocks backend edits when allowBackendChange is false and blocks shrunk files', () => {
  const longFrontend = `export function renderApp() {\n${'  console.log("ok");\n'.repeat(80)}}`;
  const beforeFiles = {
    'index.html': '<!doctype html><html><body></body></html>',
    'src/app.js': longFrontend,
    'src/api/localServer.js': 'export function saveItem(x) { localStorage.setItem("app_items", JSON.stringify(x)); }',
    'src/assets/media.js': 'export const STUDIO_ASSETS = { hero: "https://example.com/1.jpg" };',
  };

  const patchFiles = {
    'src/api/localServer.js': 'export function saveItem(x) { localStorage.setItem("renamed", JSON.stringify(x)); }',
    'src/assets/media.js': 'export const STUDIO_ASSETS = {};',
    'src/app.js': '// resto do código...',
    'index.html': '<!doctype html><html><body class="fixed"></body></html>',
  };

  const res = filterAllowedRepairPatches({
    beforeFiles,
    patchFiles,
    runtime: 'web',
    allowBackendChange: false,
  });

  assert.deepEqual(res.acceptedPaths, ['index.html']);
  assert.ok(res.blockedPaths.includes('src/api/localServer.js'));
  assert.ok(res.blockedPaths.includes('src/assets/media.js'));
  assert.ok(res.shrunkPaths.includes('src/app.js'));
  assert.equal(res.files['src/api/localServer.js'], beforeFiles['src/api/localServer.js']);
  assert.equal(res.files['src/assets/media.js'], beforeFiles['src/assets/media.js']);
  assert.equal(res.files['src/app.js'], beforeFiles['src/app.js']);
  assert.equal(res.files['index.html'], patchFiles['index.html']);
});

test('isAbbreviatedOrShrunkFile catches truncated files', () => {
  const longCode = 'const a = 1;\n'.repeat(120);
  assert.equal(isAbbreviatedOrShrunkFile(longCode, 'const a = 1;'), true);
  assert.equal(isAbbreviatedOrShrunkFile(longCode, ''), true);
  assert.equal(isAbbreviatedOrShrunkFile(longCode, longCode + 'const b = 2;\n'), false);
});

test('detectErrorRequiresBackendChange distinguishes UI bugs from backend/storage bugs', () => {
  assert.equal(detectErrorRequiresBackendChange("TypeError: Cannot read properties of null (reading 'classList')"), false);
  assert.equal(detectErrorRequiresBackendChange('Button contrast too low on mobile header'), false);
  assert.equal(detectErrorRequiresBackendChange("SyntaxError: Unexpected token in JSON.parse at localStorage"), true);
  assert.equal(detectErrorRequiresBackendChange("Uncaught SyntaxError: The requested module './api/localServer.js' does not provide an export named 'deletePrayer'"), true);
});

test('evaluateRepairOutcome rejects regressions, backend breaks, and score drops', () => {
  assert.equal(
    evaluateRepairOutcome({
      beforeOk: true,
      afterOk: false,
      backendAuditOk: true,
      mode: 'runtime_fix',
    }).accept,
    false
  );

  assert.equal(
    evaluateRepairOutcome({
      beforeOk: true,
      afterOk: true,
      backendAuditOk: false,
      mode: 'runtime_fix',
    }).accept,
    false
  );

  assert.equal(
    evaluateRepairOutcome({
      beforeOk: true,
      afterOk: true,
      backendAuditOk: true,
      beforeScore: 84,
      afterScore: 82,
      mode: 'visual_polish',
    }).accept,
    false
  );

  assert.equal(
    evaluateRepairOutcome({
      beforeOk: true,
      afterOk: true,
      backendAuditOk: true,
      beforeScore: 84,
      afterScore: 91,
      mode: 'visual_polish',
    }).accept,
    true
  );

  assert.equal(
    evaluateRepairOutcome({
      beforeOk: false,
      afterOk: true,
      backendAuditOk: true,
      mode: 'compile',
    }).accept,
    true
  );
});

test('isFatalRuntimeErrorMessage ignores harmless noise and catches real JS crashes', () => {
  assert.equal(isFatalRuntimeErrorMessage('Failed to load resource: 404 favicon.ico'), false);
  assert.equal(isFatalRuntimeErrorMessage('ResizeObserver loop limit exceeded'), false);
  assert.equal(isFatalRuntimeErrorMessage("Uncaught TypeError: Cannot read properties of null (reading 'addEventListener')"), true);
  assert.equal(isFatalRuntimeErrorMessage('ReferenceError: renderPrayers is not defined'), true);
});
