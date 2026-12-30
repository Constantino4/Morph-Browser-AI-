export type VoiceRigorLevel = 'balanced' | 'strict' | 'ultra';

export interface VoiceMicCalibration {
  noiseFloorRms: number;
  primaryVoiceRms: number;
  gateThreshold: number;
  updatedAt: number;
}

export interface VoiceMicPreferences {
  selectedDeviceId: string;
  rigorLevel: VoiceRigorLevel;
  disableAgc: boolean;
  strictConfirmationMode: boolean;
  calibrations: Record<string, VoiceMicCalibration>;
}

export interface AudioInputDeviceOption {
  deviceId: string;
  label: string;
}

export interface VoiceConditioningChain {
  inputSource: MediaStreamAudioSourceNode;
  outputNode: AudioNode;
  analyser: AnalyserNode;
  freqBins: Uint8Array<ArrayBuffer>;
  cleanup: () => void;
}

export interface PrimaryVoiceGateState {
  isOpen: boolean;
  onsetCount: number;
  lastVoiceDetectedAt: number;
  adaptiveNoiseFloor: number;
  preRollFrame: Float32Array | null;
  wasSendingAudio: boolean;
}

export interface PrimaryVoiceGateResult {
  allowAudio: boolean;
  sendPreRoll: Float32Array | null;
  emitStreamEnd: boolean;
  effectiveThreshold: number;
  speechBandRatio: number;
  reason: 'voice_active' | 'noise_blocked' | 'playback_echo_blocked' | 'startup_reject';
}

const STORAGE_KEY = 'morph_voice_mic_prefs_v1';

export function getDefaultThresholdForRigor(rigor: VoiceRigorLevel): number {
  if (rigor === 'ultra') return 0.022;
  if (rigor === 'strict') return 0.014;
  return 0.008;
}

export function loadVoiceMicPreferences(): VoiceMicPreferences {
  const defaults: VoiceMicPreferences = {
    selectedDeviceId: '',
    rigorLevel: 'balanced',
    disableAgc: false,
    strictConfirmationMode: false,
    calibrations: {},
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const rigor: VoiceRigorLevel =
      parsed?.rigorLevel === 'balanced' || parsed?.rigorLevel === 'strict' || parsed?.rigorLevel === 'ultra'
        ? parsed.rigorLevel
        : 'strict';
    const calibrations: Record<string, VoiceMicCalibration> = {};
    if (parsed?.calibrations && typeof parsed.calibrations === 'object') {
      for (const [k, v] of Object.entries(parsed.calibrations)) {
        if (v && typeof v === 'object') {
          const item = v as any;
          if (Number.isFinite(item.gateThreshold) && Number.isFinite(item.noiseFloorRms)) {
            calibrations[k] = {
              noiseFloorRms: Math.max(0.001, Math.min(0.25, Number(item.noiseFloorRms))),
              primaryVoiceRms: Math.max(0.01, Math.min(0.8, Number(item.primaryVoiceRms || 0.08))),
              gateThreshold: Math.max(0.008, Math.min(0.18, Number(item.gateThreshold))),
              updatedAt: Number(item.updatedAt || Date.now()),
            };
          }
        }
      }
    }
    return {
      selectedDeviceId: typeof parsed?.selectedDeviceId === 'string' ? parsed.selectedDeviceId : '',
      rigorLevel: rigor,
      disableAgc: typeof parsed?.disableAgc === 'boolean' ? parsed.disableAgc : false,
      strictConfirmationMode:
        typeof parsed?.strictConfirmationMode === 'boolean' ? parsed.strictConfirmationMode : false,
      calibrations,
    };
  } catch {
    return defaults;
  }
}

export function saveVoiceMicPreferences(prefs: VoiceMicPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

export function getActiveThreshold(prefs: VoiceMicPreferences): number {
  const key = prefs.selectedDeviceId || 'default';
  const calibrated = prefs.calibrations[key];
  const baseByRigor = getDefaultThresholdForRigor(prefs.rigorLevel);
  if (!calibrated) return baseByRigor;
  return computeCalibratedThreshold(
    calibrated.noiseFloorRms,
    calibrated.primaryVoiceRms,
    prefs.rigorLevel
  );
}

export function computeCalibratedThreshold(
  noiseFloorRms: number,
  primaryVoiceRms: number,
  rigor: VoiceRigorLevel
): number {
  const safeNoise = Math.max(0.002, Math.min(0.15, noiseFloorRms));
  const safeVoice = Math.max(safeNoise + 0.015, Math.min(0.65, primaryVoiceRms));
  const spread = safeVoice - safeNoise;

  const noiseMultiplier = rigor === 'ultra' ? 3.2 : rigor === 'strict' ? 2.4 : 1.8;
  const spreadFraction = rigor === 'ultra' ? 0.44 : rigor === 'strict' ? 0.32 : 0.22;

  const bySnr = safeNoise * noiseMultiplier;
  const byMidpoint = safeNoise + spread * spreadFraction;
  const raw = Math.max(bySnr, byMidpoint);

  return Math.max(0.011, Math.min(0.14, Number(raw.toFixed(4))));
}

export async function listAudioInputDevices(): Promise<AudioInputDeviceOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioInputs = devices.filter((d) => d.kind === 'audioinput');
    return audioInputs.map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label?.trim() || (d.deviceId === 'default' ? 'Microfone Padrão do Sistema' : `Microfone ${idx + 1}`),
    }));
  } catch {
    return [];
  }
}

export function createVoiceConditioningChain(
  ctx: AudioContext,
  stream: MediaStream
): VoiceConditioningChain {
  const inputSource = ctx.createMediaStreamSource(stream);

  // 1. Sub-bass & cable-thump rejection (< 75 Hz) while keeping natural vocal warmth
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 75;
  highpass.Q.value = 0.7;

  // 2. Keep up to 7.6 kHz so Portuguese sibilants/consonants (s, f, t, ch, z) stay crisp for Gemini Live
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 7600;
  lowpass.Q.value = 0.7;

  // 3. Gentle speech intelligibility boost around 2.2 kHz
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2200;
  presence.Q.value = 0.85;
  presence.gain.value = 2.5;

  // 4. Soft peak limiter to tame damaged-headset pops/crackles without boosting background noise
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 4.5;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.16;

  // 5. Spectral analyser for human voice band ratio (300 Hz – 3400 Hz)
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.45;
  const freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

  inputSource.connect(highpass);
  highpass.connect(lowpass);
  lowpass.connect(presence);
  presence.connect(compressor);
  compressor.connect(analyser);

  return {
    inputSource,
    outputNode: compressor,
    analyser,
    freqBins,
    cleanup: () => {
      try {
        inputSource.disconnect();
      } catch {}
      try {
        highpass.disconnect();
      } catch {}
      try {
        lowpass.disconnect();
      } catch {}
      try {
        presence.disconnect();
      } catch {}
      try {
        compressor.disconnect();
      } catch {}
      try {
        analyser.disconnect();
      } catch {}
    },
  };
}

export function measureSpeechBandRatio(
  analyser: AnalyserNode | null,
  freqBins: Uint8Array<ArrayBuffer> | null,
  sampleRate: number
): number {
  if (!analyser || !freqBins || freqBins.length === 0 || sampleRate <= 0) return 1;
  try {
    analyser.getByteFrequencyData(freqBins);
    const nyquist = sampleRate / 2;
    const binHz = nyquist / freqBins.length;
    let voiceEnergy = 0;
    let totalEnergy = 0;
    for (let i = 0; i < freqBins.length; i++) {
      const mag = freqBins[i];
      if (mag === 0) continue;
      const e = mag * mag;
      totalEnergy += e;
      const hz = i * binHz;
      if (hz >= 180 && hz <= 6800) {
        voiceEnergy += e;
      }
    }
    if (totalEnergy <= 10) return 0;
    return voiceEnergy / totalEnergy;
  } catch {
    return 1;
  }
}

export function createInitialGateState(initialNoiseFloor = 0.008): PrimaryVoiceGateState {
  return {
    isOpen: false,
    onsetCount: 0,
    lastVoiceDetectedAt: 0,
    adaptiveNoiseFloor: Math.max(0.002, initialNoiseFloor),
    preRollFrame: null,
    wasSendingAudio: false,
  };
}

export function evaluatePrimaryVoiceGate(params: {
  state: PrimaryVoiceGateState;
  frame: Float32Array;
  rms: number;
  speechBandRatio: number;
  isPlaybackActive: boolean;
  prefs: VoiceMicPreferences;
  nowMs?: number;
}): PrimaryVoiceGateResult {
  const { state, frame, rms, speechBandRatio, isPlaybackActive, prefs } = params;
  const now = params.nowMs ?? Date.now();
  const baseThreshold = getActiveThreshold(prefs);

  const snrMultiplier =
    prefs.rigorLevel === 'ultra' ? 2.4 : prefs.rigorLevel === 'strict' ? 1.8 : 1.3;
  const minSpeechRatio =
    prefs.rigorLevel === 'ultra' ? 0.36 : prefs.rigorLevel === 'strict' ? 0.26 : 0.14;
  const requiredOnsetFrames =
    prefs.rigorLevel === 'ultra' ? 2 : 1;
  const hangoverMs =
    prefs.rigorLevel === 'ultra' ? 550 : prefs.rigorLevel === 'strict' ? 700 : 900;

  let effectiveThreshold = Math.max(baseThreshold, state.adaptiveNoiseFloor * snrMultiplier);
  if (isPlaybackActive) {
    effectiveThreshold = Math.max(effectiveThreshold * 1.4, 0.045);
  }

  const meetsEnergy = rms >= effectiveThreshold;
  const meetsSpeechSpectrum = speechBandRatio >= minSpeechRatio || rms >= effectiveThreshold * 2.2;
  const isCandidateVoice = meetsEnergy && meetsSpeechSpectrum;

  if (!isCandidateVoice && !state.isOpen) {
    // Slowly track stationary room/headset noise floor below active speech
    const target = Math.min(rms, baseThreshold * 0.78);
    state.adaptiveNoiseFloor = Math.max(
      0.002,
      state.adaptiveNoiseFloor * 0.95 + target * 0.05
    );
  }

  if (isCandidateVoice) {
    state.onsetCount += 1;
    if (state.onsetCount >= requiredOnsetFrames) {
      const preRoll = !state.isOpen && state.preRollFrame ? state.preRollFrame : null;
      state.isOpen = true;
      state.lastVoiceDetectedAt = now;
      state.preRollFrame = null;
      state.wasSendingAudio = true;
      return {
        allowAudio: true,
        sendPreRoll: preRoll,
        emitStreamEnd: false,
        effectiveThreshold,
        speechBandRatio,
        reason: 'voice_active',
      };
    }
    // Hold 1 pre-roll frame while confirming onset so the first consonant is never clipped
    state.preRollFrame = new Float32Array(frame);
    return {
      allowAudio: false,
      sendPreRoll: null,
      emitStreamEnd: false,
      effectiveThreshold,
      speechBandRatio,
      reason: 'startup_reject',
    };
  }

  // Not currently meeting onset energy+spectrum
  state.onsetCount = 0;

  if (state.isOpen && now - state.lastVoiceDetectedAt <= hangoverMs) {
    // Natural word-ending hangover tail (still avoid letting pure echo bleed through)
    if (isPlaybackActive && rms < effectiveThreshold * 0.65) {
      state.isOpen = false;
      const emitEnd = state.wasSendingAudio;
      state.wasSendingAudio = false;
      return {
        allowAudio: false,
        sendPreRoll: null,
        emitStreamEnd: emitEnd,
        effectiveThreshold,
        speechBandRatio,
        reason: 'playback_echo_blocked',
      };
    }
    return {
      allowAudio: true,
      sendPreRoll: null,
      emitStreamEnd: false,
      effectiveThreshold,
      speechBandRatio,
      reason: 'voice_active',
    };
  }

  // Gate closed
  const emitEnd = state.wasSendingAudio;
  state.isOpen = false;
  state.wasSendingAudio = false;
  state.preRollFrame = new Float32Array(frame);

  return {
    allowAudio: false,
    sendPreRoll: null,
    emitStreamEnd: emitEnd,
    effectiveThreshold,
    speechBandRatio,
    reason: isPlaybackActive ? 'playback_echo_blocked' : 'noise_blocked',
  };
}

export function normalizeRmsToPercent(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0) return 0;
  // Logarithmic perceptually-useful meter between 0.002 and 0.28
  const clamped = Math.max(0.001, Math.min(0.32, rms));
  const pct = (Math.log10(clamped / 0.001) / Math.log10(0.32 / 0.001)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}
