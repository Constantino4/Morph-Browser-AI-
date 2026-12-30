import {
  ENGINE_RENDERER_JS,
  ENGINE_TEXTURES_JS,
  ENGINE_AUDIO_JS,
  ENGINE_ASSETS_JS,
} from './render-and-assets';
import {
  ENGINE_WORLD_BUILDER_JS,
  ENGINE_VEHICLES_JS,
} from './worlds-and-vehicles';
import {
  ENGINE_COMBAT_JS,
  ENGINE_GAME_HOST_JS,
} from './combat-and-host';
import {
  ENGINE_ECS_JS,
  ENGINE_PHYSICS_JS,
  ENGINE_SHADERS_JS,
  ENGINE_PARTICLES_JS,
} from './systems-core';
import {
  ENGINE_TERRAIN_JS,
  ENGINE_AI_JS,
  ENGINE_ANIMATION_JS,
  ENGINE_INPUT_JS,
} from './systems-world';

export interface EngineModuleDescriptor {
  id: string;
  filePath: string;
  title: string;
  category: 'core' | 'graphics' | 'physics' | 'gameplay' | 'audio_input';
  summary: string;
  usedFor: string;
  exportsList: string[];
  snippet: string;
}

export function getGame3DEngineFiles(): Record<string, string> {
  return {
    'src/engine/ecs.js': ENGINE_ECS_JS,
    'src/engine/physics.js': ENGINE_PHYSICS_JS,
    'src/engine/shaders.js': ENGINE_SHADERS_JS,
    'src/engine/particles.js': ENGINE_PARTICLES_JS,
    'src/engine/terrain.js': ENGINE_TERRAIN_JS,
    'src/engine/ai.js': ENGINE_AI_JS,
    'src/engine/animation.js': ENGINE_ANIMATION_JS,
    'src/engine/input.js': ENGINE_INPUT_JS,
    'src/engine/renderer.js': ENGINE_RENDERER_JS,
    'src/engine/textures.js': ENGINE_TEXTURES_JS,
    'src/engine/audio.js': ENGINE_AUDIO_JS,
    'src/engine/assets.js': ENGINE_ASSETS_JS,
    'src/engine/worldBuilder.js': ENGINE_WORLD_BUILDER_JS,
    'src/engine/vehicles.js': ENGINE_VEHICLES_JS,
    'src/engine/combat.js': ENGINE_COMBAT_JS,
    'src/engine/gameHost.js': ENGINE_GAME_HOST_JS,
  };
}

export function getGame3DEngineCatalog(): EngineModuleDescriptor[] {
  return [
    {
      id: 'physics',
      filePath: 'src/engine/physics.js',
      title: 'Física 3D, Colisões & Raycast',
      category: 'physics',
      summary: 'Corpos rígidos (Rigidbody), gravidade, colisores Box/Sphere/Capsule, Raycasting contínuo e física de veículos com suspensão.',
      usedFor: 'Impedir objetos de atravessar paredes, colisões realistas, deteção de disparos/mira e condução com suspensão.',
      exportsList: ['PhysicsWorld', 'Rigidbody', 'Collider', 'VehiclePhysics'],
      snippet: `import { PhysicsWorld, Rigidbody, Collider } from '../engine/physics.js';
const physics = new PhysicsWorld({ gravity: -22 });
const boxRb = physics.addBody(new Rigidbody({
  position: new THREE.Vector3(0, 6, 0),
  restitution: 0.45,
  collider: new Collider({ shape: 'box', halfExtents: new THREE.Vector3(0.6, 0.6, 0.6) }),
}));`,
    },
    {
      id: 'ecs',
      filePath: 'src/engine/ecs.js',
      title: 'ECS, Prefabs, Save & NetSync',
      category: 'core',
      summary: 'Arquitetura Entity-Component-System (World), registo de Prefabs reutilizáveis, EventBus, SaveSystem (localStorage) e NetSync (BroadcastChannel).',
      usedFor: 'Escalar mundos grandes sem código acoplado, gravar progresso e sincronizar estado multi-instância.',
      exportsList: ['World', 'PrefabRegistry', 'EventBus', 'SaveSystem', 'NetSync'],
      snippet: `import { World, PrefabRegistry, SaveSystem, NetSync } from '../engine/ecs.js';
const world = new World();
const prefabs = new PrefabRegistry();
const save = new SaveSystem('meu_projeto');`,
    },
    {
      id: 'shaders',
      filePath: 'src/engine/shaders.js',
      title: 'Biblioteca de Shaders GLSL',
      category: 'graphics',
      summary: 'Shaders GPU em GLSL: Água com Fresnel/ondas, Lava/Fogo FBM, Campo de Força holográfico, Dissolve, Folhagem ao vento, Toon/Cel e Feixes Volumétricos.',
      usedFor: 'Efeitos visuais em tempo real na placa gráfica (GPU) a 60fps sem pesar no processador.',
      exportsList: [
        'createWaterShaderMaterial',
        'createFireLavaShaderMaterial',
        'createForceFieldShaderMaterial',
        'createDissolveMaterial',
        'createFoliageWindMaterial',
        'createToonMaterial',
        'createVolumetricBeamMaterial',
      ],
      snippet: `import { createWaterShaderMaterial, createForceFieldShaderMaterial } from '../engine/shaders.js';
const waterMat = createWaterShaderMaterial({ shallowColor: 0x0ea5e9, deepColor: 0x0c4a6e });
// No loop: waterMat.uniforms.uTime.value = t;`,
    },
    {
      id: 'renderer',
      filePath: 'src/engine/renderer.js',
      title: 'Renderer WebGL, Bloom, LOD & Instancing',
      category: 'graphics',
      summary: 'Motor Three.js com ACESFilmicToneMapping, RoomEnvironment PBR, EffectComposer (UnrealBloom + Vignette/Chromatic + FXAA), InstancedMesh batcher e LOD.',
      usedFor: 'Iluminação cinematográfica PBR, pós-processamento e renderização de milhares de objetos sem quedas de FPS.',
      exportsList: ['createAAARenderer', 'createAtmosphericSkyDome', 'createInstancedBatch', 'createLODGroup'],
      snippet: `import { createAAARenderer, createAtmosphericSkyDome, createInstancedBatch } from '../engine/renderer.js';
const engine = createAAARenderer(canvas, 'ultra');
createAtmosphericSkyDome(engine.scene, 'day_village');`,
    },
    {
      id: 'terrain',
      filePath: 'src/engine/terrain.js',
      title: 'Terreno Procedural (Heightmap & Normals)',
      category: 'physics',
      summary: 'Gerador de terreno multi-bioma por ruído FBM com consulta exata de altitude getGroundHeight(x,z) e normais de inclinação.',
      usedFor: 'Montanhas, vales, alinhamento de rodas/pés à inclinação do solo e biomas automáticos.',
      exportsList: ['TerrainEngine'],
      snippet: `import { TerrainEngine } from '../engine/terrain.js';
const terrain = new TerrainEngine({ size: 180, amplitude: 7, flatRadius: 14 });
terrain.buildMesh(engine.scene);`,
    },
    {
      id: 'ai',
      filePath: 'src/engine/ai.js',
      title: 'IA: NavMesh Grid A* & Behavior FSM',
      category: 'gameplay',
      summary: 'Grelha de navegação automática a partir dos colisores, algoritmo A* com suavização de linha de visão, máquina de estados (FSM) e Pool de Tokens.',
      usedFor: 'Personagens/NPCs que contornam paredes, patrulham, perseguem, flanqueiam ou fogem inteligentemente.',
      exportsList: ['NavGrid', 'BehaviorAgent', 'AttackTokenPool'],
      snippet: `import { NavGrid, BehaviorAgent } from '../engine/ai.js';
const nav = new NavGrid(120, 120, 2.5);
nav.bakeFromPhysics(physics);
const path = nav.findPath(startX, startZ, goalX, goalZ);`,
    },
    {
      id: 'animation',
      filePath: 'src/engine/animation.js',
      title: 'Animação Esquelética GLB & IK Procedural',
      category: 'gameplay',
      summary: 'Máquina de estados de animação com crossFadeTo sincronizado à velocidade, carregador GLB e Inverse Kinematics (IK) de 2 ossos e Ragdoll.',
      usedFor: 'Transições fluidas entre parado/andar/correr, personagens 3D articulados e resposta física de membros.',
      exportsList: ['AnimationStateMachine', 'solveTwoBoneIK', 'triggerRagdollPose', 'createAnimatedCharacter'],
      snippet: `import { AnimationStateMachine, solveTwoBoneIK, createAnimatedCharacter } from '../engine/animation.js';
const char = await createAnimatedCharacter({ model: 'soldier', renderer: engine.renderer });`,
    },
    {
      id: 'particles',
      filePath: 'src/engine/particles.js',
      title: 'Sistema de Partículas VFX (Zero-GC)',
      category: 'graphics',
      summary: 'Ring-buffer em InstancedMesh pré-alocado para explosões, fogo, fumo, faíscas e poeira sem criar lixo de memória.',
      usedFor: 'Efeitos visuais intensos a 60fps constantes em mobile e desktop.',
      exportsList: ['ParticleSystem'],
      snippet: `import { ParticleSystem } from '../engine/particles.js';
const vfx = new ParticleSystem(engine.scene, 500);
vfx.emitBurst(pos, { count: 18, color: 0xf97316 });`,
    },
    {
      id: 'audio',
      filePath: 'src/engine/audio.js',
      title: 'Áudio 3D Espacial & Síntese Web Audio',
      category: 'audio_input',
      summary: 'Sintetizador procedural offline + SpatialAudioEngine com Web Audio PannerNode HRTF sincronizado com a câmara 3D.',
      usedFor: 'Som direcional 3D (esquerda/direita/distância) e efeitos sonoros sem ficheiros MP3 externos.',
      exportsList: ['MorphAudioSynth', 'SpatialAudioEngine'],
      snippet: `import { SpatialAudioEngine } from '../engine/audio.js';
const audio = new SpatialAudioEngine();
audio.playSpatialPing(sourceVec3, engine.camera, 640);`,
    },
    {
      id: 'input',
      filePath: 'src/engine/input.js',
      title: 'Input Unificado & Câmara Rig Inteligente',
      category: 'audio_input',
      summary: 'Teclado, Rato/PointerLock, Gamepad API, Joystick tátil, Input Buffering, Coyote Time e Câmara (1ª/3ª pessoa, Chase, Orbital) com colisão anti-parede e shake.',
      usedFor: 'Controlo responsivo em PC/Comando/Telemóvel e câmara suave que nunca atravessa paredes.',
      exportsList: ['InputManager', 'CameraRig'],
      snippet: `import { InputManager, CameraRig } from '../engine/input.js';
const input = new InputManager(canvas);
const camRig = new CameraRig(engine.camera, { mode: 'third_person', distance: 5.5 });`,
    },
    {
      id: 'textures',
      filePath: 'src/engine/textures.js',
      title: 'Gerador Procedural de Texturas PBR',
      category: 'graphics',
      summary: 'Texturas procedurais CanvasTexture (albedo, bump, roughness, asfalto, pedra, relva, fachadas e sombras de contacto).',
      usedFor: 'Materiais ricos e leves gerados em milissegundos sem depender de servidores externos.',
      exportsList: [
        'createTerrainTexture',
        'createTerrainBumpTexture',
        'createRoughnessNoiseTexture',
        'createContactShadowTexture',
        'createAsphaltRoadTexture',
        'createSidewalkTexture',
        'createFacadeTexture',
        'createStonePlatformTexture',
      ],
      snippet: `import { createTerrainTexture, createAsphaltRoadTexture, createSidewalkTexture, createFacadeTexture } from '../engine/textures.js';
const tex = createTerrainTexture(engine.renderer, 'village');
const asphalt = createAsphaltRoadTexture(engine.renderer);
const sidewalk = createSidewalkTexture(engine.renderer);`,
    },
  ];
}
