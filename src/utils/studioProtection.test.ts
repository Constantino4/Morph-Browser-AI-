import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectProjectFeatures,
  mergeProtectedFeatures,
  auditProtectedFeatures,
  serializeProtectedFeaturesJson,
  parseProtectedFeaturesJson,
  buildProtectedFeaturesPromptBlock,
} from './studioProtection';

test('detects camera sensitivity, custom button, and controls', () => {
  const files = {
    'index.html': `<!DOCTYPE html><html><body>
      <div id="hud">
        <input id="cam-sensitivity" type="range" aria-label="Sensibilidade da câmara" />
        <button id="btn-turbo">Turbo</button>
        <button id="start-btn">Jogar</button>
      </div>
    </body></html>`,
    'src/game/main.js': `
      let lookSensitivity = 1.2;
      window.addEventListener('keydown', (e) => {});
      let camYaw = 0;
    `,
  };

  const features = detectProjectFeatures(files, 'game3d');
  const ids = features.map((f) => f.id);
  assert.ok(ids.includes('feat_camera_sensitivity'));
  assert.ok(ids.includes('feat_btn_btn_turbo'));
  assert.ok(ids.includes('feat_range_cam_sensitivity'));
  assert.ok(ids.includes('feat_camera_orbit_look'));
  assert.ok(ids.includes('feat_keyboard_controls'));
});

test('audits regression when adding a button drops camera sensitivity', () => {
  const beforeFiles = {
    'index.html': `<input id="cam-sensitivity" type="range" /><button id="start-btn">Play</button>`,
    'src/game/main.js': `let lookSensitivity = 1.0; document.getElementById('cam-sensitivity')?.addEventListener('input', () => {});`,
  };
  const features = detectProjectFeatures(beforeFiles, 'game3d');

  // Bad edit: adds btn-jump-boost but removes cam-sensitivity and lookSensitivity
  const regressedFiles = {
    'index.html': `<button id="btn-jump-boost">Boost</button><button id="start-btn">Play</button>`,
    'src/game/main.js': `document.getElementById('btn-jump-boost')?.addEventListener('click', () => {});`,
  };
  const badAudit = auditProtectedFeatures(beforeFiles, regressedFiles, features);
  assert.equal(badAudit.ok, false);
  assert.ok(badAudit.missingFeatures.some((m) => m.feature.id === 'feat_camera_sensitivity'));

  // Good edit: preserves sensitivity and adds btn-jump-boost
  const goodFiles = {
    'index.html': `<input id="cam-sensitivity" type="range" /><button id="btn-jump-boost">Boost</button><button id="start-btn">Play</button>`,
    'src/game/main.js': `let lookSensitivity = 1.0; document.getElementById('cam-sensitivity')?.addEventListener('input', () => {}); document.getElementById('btn-jump-boost')?.addEventListener('click', () => {});`,
  };
  const goodAudit = auditProtectedFeatures(beforeFiles, goodFiles, features);
  assert.equal(goodAudit.ok, true);
  assert.equal(goodAudit.missingFeatures.length, 0);
});

test('merge preserves user unlocked state while adding new markers', () => {
  const existing = [
    {
      id: 'feat_audio_engine',
      label: 'Sistema de áudio',
      category: 'audio' as const,
      locked: false,
      autoDetected: true,
      markers: ['AudioContext'],
      createdAt: 100,
    },
  ];
  const detected = [
    {
      id: 'feat_audio_engine',
      label: 'Sistema de áudio e som',
      category: 'audio' as const,
      locked: true,
      autoDetected: true,
      markers: ['AudioContext', 'mute-btn'],
      createdAt: 200,
    },
  ];
  const merged = mergeProtectedFeatures(existing, detected);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].locked, false);
  assert.deepEqual(merged[0].markers, ['AudioContext', 'mute-btn']);

  const roundTrip = parseProtectedFeaturesJson(serializeProtectedFeaturesJson(merged));
  assert.equal(roundTrip.length, 1);
  assert.equal(roundTrip[0].locked, false);

  const promptBlock = buildProtectedFeaturesPromptBlock([
    { ...merged[0], locked: true },
  ]);
  assert.ok(promptBlock.includes('CONTRATO DE FUNÇÕES PROTEGIDAS'));
  assert.ok(promptBlock.includes('mute-btn'));
});
