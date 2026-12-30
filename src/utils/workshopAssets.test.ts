import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultWorkshopAssets,
  normalizeWorkshopAssets,
  generateWorkshopAssetsJsModule,
  applyWorkshopAssetsToFiles,
  createWorkshopShowcaseFiles,
  WORKSHOP_JSON_PATH,
  WORKSHOP_JS_PATH,
} from './workshopAssets';
import {
  AAA_PIPELINE_GUIDE_STEPS,
  WORKSHOP_AMBIENCE_PRESETS,
  WORKSHOP_CHARACTER_PRESETS,
  WORKSHOP_OBSTACLE_PRESETS,
  WORKSHOP_SCENARIO_PRESETS,
  WORKSHOP_VEHICLE_PRESETS,
  WORKSHOP_VOICE_PRESETS,
} from './workshopCatalog';

test('normalizes invalid workshop inputs safely with articulated pbr3d default', () => {
  const normalized = normalizeWorkshopAssets({
    character: {
      name: 'Atleta',
      renderMode: 'invalid' as any,
      cutoutMode: 'invalid' as any,
      photoUrl: 'javascript:alert(1)',
      skinColor: 'not-a-hex',
      hairColor: '#112233',
      shirtColor: '#00ff88',
      vestColor: '#254a73',
      pantsColor: '#111111',
      shoeColor: '#ffffff',
      scale: 99,
      animation: 'invalid' as any,
      speedMultiplier: -2,
      clothRoughness: 4,
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: true,
      accessoryWatch: false,
      accessoryBackpack: false,
      accessoryCap: false,
    },
  });
  assert.equal(normalized.character.scale, 1.4);
  assert.equal(normalized.character.speedMultiplier, 0.6);
  assert.equal(normalized.character.animation, 'run');
  assert.equal(normalized.character.renderMode, 'pbr3d');
  assert.equal(normalized.character.cutoutMode, 'auto');
  assert.equal(normalized.character.photoUrl, undefined);
  assert.equal(normalized.character.clothRoughness, 0.95);
  assert.equal(normalized.character.hairColor, '#112233');
  assert.match(normalized.character.skinColor, /^#[0-9a-f]{6}$/);
});

test('generates PBR + photo25d ES module and applies cleanly to project files', () => {
  const cfg = createDefaultWorkshopAssets();
  cfg.character.shirtColor = '#10b981';
  cfg.character.renderMode = 'photo25d';
  cfg.character.photoUrl = '/assets/workshop/char_tactical_hero.jpg';
  cfg.vehicle.bodyStyle = 'suv';
  cfg.obstacle.style = 'crate';
  cfg.environment.skyPreset = 'night';

  const js = generateWorkshopAssetsJsModule(cfg);
  assert.ok(js.includes('export const WORKSHOP_ASSETS'));
  assert.ok(js.includes('createWorkshopCharacter'));
  assert.ok(js.includes('createWorkshopVehicle'));
  assert.ok(js.includes('createWorkshopObstacle'));
  assert.ok(js.includes('applyWorkshopEnvironment'));
  assert.ok(js.includes('createWorkshopAudioEngine'));
  assert.ok(js.includes('__MORPH_ASSET_BASE__'));
  assert.ok(js.includes('createAsphaltMaps'));
  assert.ok(js.includes('createFabricMaps'));
  assert.ok(js.includes('#10b981'));

  const applied = applyWorkshopAssetsToFiles(
    {
      'index.html': '<html></html>',
      'src/game/main.js': `import * as THREE from 'three';\nconsole.log(THREE);`,
    },
    cfg
  );
  assert.ok(WORKSHOP_JSON_PATH in applied.files);
  assert.ok(WORKSHOP_JS_PATH in applied.files);
  assert.ok(applied.files['src/game/main.js'].includes('./workshopAssets.js'));
  assert.ok(applied.touchedFiles.includes(WORKSHOP_JS_PATH));
});

test('normalizes audio config safely and rejects unsafe voice data URLs', () => {
  const normalized = normalizeWorkshopAssets({
    audio: {
      ambiencePreset: 'invalid_ambience' as any,
      musicEnabled: false,
      sfxEnabled: true,
      volume: 9.5,
      voiceName: 'UnknownVoice' as any,
      voiceLineText: '  Pronto para correr!  ',
      voiceStyle: 'Épico',
      voiceAudioDataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
    },
  });
  assert.equal(normalized.audio.ambiencePreset, 'mountain_breeze');
  assert.equal(normalized.audio.musicEnabled, false);
  assert.equal(normalized.audio.sfxEnabled, true);
  assert.equal(normalized.audio.volume, 1);
  assert.equal(normalized.audio.voiceName, 'Fenrir');
  assert.equal(normalized.audio.voiceLineText, 'Pronto para correr!');
  assert.equal(normalized.audio.voiceAudioDataUrl, undefined);

  const validWav = normalizeWorkshopAssets({
    audio: {
      ...normalized.audio,
      voiceAudioDataUrl: 'data:audio/wav;base64,UklGRiQAAABXQVZF',
    },
  });
  assert.equal(validWav.audio.voiceAudioDataUrl, 'data:audio/wav;base64,UklGRiQAAABXQVZF');
});

test('creates complete panoramic showcase files with PBR asphalt, audio, sensitivity & controls', () => {
  const cfg = createDefaultWorkshopAssets();
  const files = createWorkshopShowcaseFiles(cfg);
  assert.ok(files['index.html'].includes('cam-sensitivity'));
  assert.ok(files['index.html'].includes('mobile-controls'));
  assert.ok(files['index.html'].includes('voice-btn'));
  assert.ok(files['index.html'].includes('mute-btn'));
  assert.ok(files['src/game/main.js'].includes('createWorkshopCharacter'));
  assert.ok(files['src/game/main.js'].includes('createWorkshopAudioEngine'));
  assert.ok(files['src/game/main.js'].includes('createAsphaltMaps'));
  assert.ok(files['src/game/main.js'].includes('resolveAssetUrl'));
  assert.ok(files['src/game/main.js'].includes('isSoftwareGl'));
  assert.ok(files[WORKSHOP_JS_PATH].includes('WORKSHOP_ASSETS'));
});

test('global catalog presets reference real local assets on disk', () => {
  assert.ok(WORKSHOP_CHARACTER_PRESETS.length >= 6);
  assert.ok(WORKSHOP_VEHICLE_PRESETS.length >= 4);
  assert.ok(WORKSHOP_SCENARIO_PRESETS.length >= 4);
  assert.ok(WORKSHOP_OBSTACLE_PRESETS.length >= 6);
  assert.ok(WORKSHOP_AMBIENCE_PRESETS.length >= 5);
  assert.ok(WORKSHOP_VOICE_PRESETS.length >= 5);
  assert.equal(AAA_PIPELINE_GUIDE_STEPS.length, 5);

  const checkPublicAsset = (url?: string) => {
    if (!url || !url.startsWith('/assets/')) return;
    const disk = path.resolve(process.cwd(), 'public', url.slice(1));
    assert.ok(fs.existsSync(disk), `Asset missing on disk: ${url}`);
  };

  for (const ch of WORKSHOP_CHARACTER_PRESETS) checkPublicAsset(ch.thumbnailUrl);
  for (const sc of WORKSHOP_SCENARIO_PRESETS) checkPublicAsset(sc.thumbnailUrl);
});
