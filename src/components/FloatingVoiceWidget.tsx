import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  Loader2,
  AlertTriangle,
  SlidersHorizontal,
  Check,
  RotateCcw,
  MessageSquareText,
} from 'lucide-react';
import {
  AgentState,
  AutofillConfirmRequest,
  BackgroundTabTask,
  BrowserObservation,
  ChatMessage,
  CodeProject,
  EncryptedCredentialRecord,
  GeneratedImageData,
  SitePermissionSetting,
  UiControlPayload,
  VaultCredentialMeta,
  VoiceProfileId,
  WorkspaceConfirmPayload,
} from '../types/agent';
import { getMicrophoneBlockedMessage } from '../utils/sitePermissions';
import { getWorkspaceAccessToken, onWorkspaceTokenChange } from '../firebase';
import type { GlobalPopupRequest } from './GlobalInputPopup';
import {
  type AudioInputDeviceOption,
  type PrimaryVoiceGateState,
  type VoiceConditioningChain,
  type VoiceMicPreferences,
  type VoiceRigorLevel,
  computeCalibratedThreshold,
  createInitialGateState,
  createVoiceConditioningChain,
  evaluatePrimaryVoiceGate,
  getActiveThreshold,
  listAudioInputDevices,
  loadVoiceMicPreferences,
  measureSpeechBandRatio,
  normalizeRmsToPercent,
  saveVoiceMicPreferences,
} from '../services/voiceAudioFilter';

export interface FloatingVoiceWidgetProps {
  isOpen: boolean;
  sessionId: string;
  voiceProfile?: VoiceProfileId;
  microphonePermission?: SitePermissionSetting;
  soundEnabled?: boolean;
  agentState: AgentState;
  isBrowserOpen: boolean;
  messages: ChatMessage[];
  popupSubmitSignal?: { seq: number; fields: Record<string, string> } | null;
  onClose: () => void;
  onVoiceRunStarted: (runId: string, objective: string) => void;
  onBrowserSync: (observation: BrowserObservation) => void;
  onConfirmSync: (requestId: string, approved: boolean) => void;
  onResumeSync: (requestId: string, action: 'submit' | 'continue' | 'cancel') => void;
  onAgentStopped: () => void;
  onSetVisualizarOpen: (open: boolean) => void;
  onPostToChat: (message: string) => void;
  onGeneratedImage?: (image: GeneratedImageData, caption?: string) => void;
  onOpenGlobalPopup: (request: GlobalPopupRequest) => void;
  onUpdateGlobalPopup: (fields: Record<string, string>, submit?: boolean) => void;
  onWorkspaceConfirmRequest?: (request: WorkspaceConfirmPayload) => void;
  onWorkspaceAuthRequired?: () => void;
  onBackgroundTabsUpdate?: (tasks: BackgroundTabTask[]) => void;
  onAutofillConfirmRequired?: (request: AutofillConfirmRequest) => void;
  onVaultCredentialSaved?: (payload: { meta: VaultCredentialMeta; envelope: EncryptedCredentialRecord }) => void;
  onSessionSyncNeeded?: (reason?: string) => void;
  onStudioProjectCreated?: (project: CodeProject) => void;
  onUiControl?: (control: UiControlPayload) => void;
}

type VoiceConnectionStatus =
  | 'idle'
  | 'permission'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'executing'
  | 'error';

type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied';

const CONTINUOUS_VOICE_KEY = 'morph_voice_continuous_bg_v1';
const ORB_POS_KEY = 'morph_voice_orb_pos_v1';
const ORB_SIZE = 76;

function clampOrbPos(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const pad = 12;
  const maxX = Math.max(pad, window.innerWidth - ORB_SIZE - pad);
  const maxY = Math.max(pad, window.innerHeight - ORB_SIZE - pad);
  return {
    x: Math.max(pad, Math.min(maxX, x)),
    y: Math.max(pad, Math.min(maxY, y)),
  };
}

const WORKLET_PROCESSOR_CODE = `
class MorphPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._targetFrames = 800;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer.push(channel[i]);
    }
    if (this._buffer.length >= this._targetFrames) {
      const chunk = new Float32Array(this._buffer);
      this._buffer.length = 0;
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor('morph-pcm-capture', MorphPcmCaptureProcessor);
`;

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || fromRate <= 0) return input;
  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIdx - idx0;
    output[i] = input[idx0] * (1 - frac) + input[idx1] * frac;
  }
  return output;
}

function floatToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Float32(base64: string): Float32Array {
  const binary = atob(base64);
  const evenLen = binary.length - (binary.length % 2);
  if (evenLen <= 0) return new Float32Array(0);
  const bytes = new Uint8Array(evenLen);
  for (let i = 0; i < evenLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, 0, evenLen / 2);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export const FloatingVoiceWidget: React.FC<FloatingVoiceWidgetProps> = ({
  isOpen,
  sessionId,
  voiceProfile = 'Aoede',
  microphonePermission = 'ask',
  soundEnabled = true,
  agentState,
  isBrowserOpen,
  messages,
  popupSubmitSignal,
  onClose,
  onVoiceRunStarted,
  onBrowserSync,
  onConfirmSync,
  onResumeSync,
  onAgentStopped,
  onSetVisualizarOpen,
  onPostToChat,
  onGeneratedImage,
  onOpenGlobalPopup,
  onUpdateGlobalPopup,
  onWorkspaceConfirmRequest,
  onWorkspaceAuthRequired,
  onBackgroundTabsUpdate,
  onAutofillConfirmRequired,
  onVaultCredentialSaved,
  onSessionSyncNeeded,
  onStudioProjectCreated,
  onUiControl,
}) => {
  const [status, setStatus] = useState<VoiceConnectionStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userTranscript, setUserTranscript] = useState<string>('');
  const [assistantTranscript, setAssistantTranscript] = useState<string>('');
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);

  const [orbPos, setOrbPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    try {
      const saved = window.localStorage.getItem(ORB_POS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
          return clampOrbPos(Number(parsed.x), Number(parsed.y));
        }
      }
    } catch {}
    return clampOrbPos(window.innerWidth - ORB_SIZE - 24, window.innerHeight - ORB_SIZE - 96);
  });
  const orbContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const [micPrefs, setMicPrefs] = useState<VoiceMicPreferences>(() => loadVoiceMicPreferences());
  const [audioDevices, setAudioDevices] = useState<AudioInputDeviceOption[]>([]);
  const [showAudioDrawer, setShowAudioDrawer] = useState(false);
  const [gateBadgeState, setGateBadgeState] = useState<'blocked' | 'voice' | 'muted' | 'echo'>('blocked');
  const [meterPctLabel, setMeterPctLabel] = useState<number>(0);
  const [calibrationStep, setCalibrationStep] = useState<'idle' | 'silence' | 'speech' | 'done'>('idle');
  const [calibrationSummary, setCalibrationSummary] = useState<string | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setOrbPos((prev) => clampOrbPos(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (orbContainerRef.current && !orbContainerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
        setShowAudioDrawer(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsMenuOpen(false);
      setShowAudioDrawer(false);
      setShowTranscript(false);
    }
  }, [isOpen]);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dspChainRef = useRef<VoiceConditioningChain | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const orbRingRef = useRef<HTMLDivElement | null>(null);
  const meterFillRef = useRef<HTMLDivElement | null>(null);
  const micRmsRef = useRef<number>(0);
  const isVoicePassingRef = useRef<boolean>(false);
  const gateStateRef = useRef<PrimaryVoiceGateState>(createInitialGateState());
  const micPrefsRef = useRef<VoiceMicPreferences>(micPrefs);
  const calibrationCollectorRef = useRef<{
    phase: 'idle' | 'silence' | 'speech';
    silenceSamples: number[];
    speechSamples: number[];
  }>({ phase: 'idle', silenceSamples: [], speechSamples: [] });
  const calibrationTimerRef = useRef<number | null>(null);
  const lastMeterUiSyncRef = useRef<number>(0);

  const [micPermission, setMicPermission] = useState<MicPermissionState>('unknown');
  const [continuousMode, setContinuousMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(CONTINUOUS_VOICE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [reconnectCount, setReconnectCount] = useState(0);

  const rafIdRef = useRef<number | null>(null);
  const statusRef = useRef<VoiceConnectionStatus>('idle');
  const speakingEndTimerRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const continuousModeRef = useRef<boolean>(continuousMode);
  const micPermissionRef = useRef<MicPermissionState>(micPermission);
  const permStatusRef = useRef<PermissionStatus | null>(null);

  const isMutedRef = useRef(false);
  const isClosingRef = useRef(false);
  const sessionSeqRef = useRef(0);
  const messagesRef = useRef(messages);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const lastPlaybackEndWallRef = useRef<number>(0);

  useEffect(() => {
    micPermissionRef.current = micPermission;
  }, [micPermission]);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
    try {
      window.localStorage.setItem(CONTINUOUS_VOICE_KEY, continuousMode ? '1' : '0');
    } catch {}
  }, [continuousMode]);

  useEffect(() => {
    micPrefsRef.current = micPrefs;
    saveVoiceMicPreferences(micPrefs);
  }, [micPrefs]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const callbacksRef = useRef({
    onVoiceRunStarted,
    onBrowserSync,
    onConfirmSync,
    onResumeSync,
    onAgentStopped,
    onSetVisualizarOpen,
    onPostToChat,
    onGeneratedImage,
    onOpenGlobalPopup,
    onUpdateGlobalPopup,
    onWorkspaceConfirmRequest,
    onWorkspaceAuthRequired,
    onBackgroundTabsUpdate,
    onAutofillConfirmRequired,
    onVaultCredentialSaved,
    onSessionSyncNeeded,
    onStudioProjectCreated,
    onUiControl,
  });

  useEffect(() => {
    callbacksRef.current = {
      onVoiceRunStarted,
      onBrowserSync,
      onConfirmSync,
      onResumeSync,
      onAgentStopped,
      onSetVisualizarOpen,
      onPostToChat,
      onGeneratedImage,
      onOpenGlobalPopup,
      onUpdateGlobalPopup,
      onWorkspaceConfirmRequest,
      onWorkspaceAuthRequired,
      onBackgroundTabsUpdate,
      onAutofillConfirmRequired,
      onVaultCredentialSaved,
      onSessionSyncNeeded,
      onStudioProjectCreated,
      onUiControl,
    };
  }, [
    onVoiceRunStarted,
    onBrowserSync,
    onConfirmSync,
    onResumeSync,
    onAgentStopped,
    onSetVisualizarOpen,
    onPostToChat,
    onGeneratedImage,
    onOpenGlobalPopup,
    onUpdateGlobalPopup,
    onWorkspaceConfirmRequest,
    onWorkspaceAuthRequired,
    onBackgroundTabsUpdate,
    onAutofillConfirmRequired,
    onVaultCredentialSaved,
    onSessionSyncNeeded,
    onStudioProjectCreated,
    onUiControl,
  ]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Smooth rAF DOM orb ring & live voice meter animation without React state spam
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const tick = () => {
      if (!alive) return;
      const ring = orbRingRef.current;
      const meterFill = meterFillRef.current;
      const curStatus = statusRef.current;
      const rms = micRmsRef.current;

      if (ring) {
        if (curStatus === 'listening' && !isMutedRef.current && isVoicePassingRef.current) {
          const scale = 1 + Math.min(0.45, rms * 4.2);
          ring.style.transform = `scale(${scale.toFixed(3)})`;
        } else if (curStatus === 'speaking') {
          const wave = 1.14 + Math.sin(performance.now() * 0.012) * 0.08;
          ring.style.transform = `scale(${wave.toFixed(3)})`;
        } else {
          ring.style.transform = 'scale(1)';
        }
      }

      if (meterFill) {
        const pct = isMutedRef.current ? 0 : normalizeRmsToPercent(rms);
        meterFill.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
        const now = performance.now();
        if (now - lastMeterUiSyncRef.current > 120) {
          lastMeterUiSyncRef.current = now;
          setMeterPctLabel(pct);
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };
    rafIdRef.current = requestAnimationFrame(tick);
    return () => {
      alive = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isOpen]);

  // Keep list of available microphones updated when devices are plugged/unplugged
  useEffect(() => {
    if (!isOpen) return;
    void listAudioInputDevices().then(setAudioDevices);
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = () => {
      void listAudioInputDevices().then(setAudioDevices);
    };
    md.addEventListener('devicechange', onChange);
    return () => md.removeEventListener('devicechange', onChange);
  }, [isOpen]);

  // Sync recent chat messages whenever chat updates while voice session is open
  useEffect(() => {
    const ws = wsRef.current;
    if (!isOpen || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const compact = messages.slice(-14).map((m) => ({
        role: m.role,
        content: (m.content || m.browsing?.statusText || '').slice(0, 500),
        timestamp: m.timestamp,
      }));
      ws.send(JSON.stringify({ type: 'chat_sync', messages: compact }));
    } catch {}
  }, [isOpen, messages]);

  // Notify live voice when user manually submits GlobalInputPopup
  useEffect(() => {
    if (!popupSubmitSignal || !isOpen) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify({ type: 'popup_submitted', fields: popupSubmitSignal.fields }));
    } catch {}
  }, [popupSubmitSignal, isOpen]);

  // Keep live voice bridge updated with the user's in-memory Google Workspace access token
  useEffect(() => {
    if (!isOpen) return;
    const unsub = onWorkspaceTokenChange((token) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'workspace_token', token: token || '' }));
        } catch {}
      }
    });
    return unsub;
  }, [isOpen]);

  const stopPlaybackQueue = useCallback(() => {
    if (speakingEndTimerRef.current !== null) {
      window.clearTimeout(speakingEndTimerRef.current);
      speakingEndTimerRef.current = null;
    }
    activeSourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
      } catch {}
    });
    activeSourcesRef.current = [];
    if (playbackCtxRef.current) {
      nextStartTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    lastPlaybackEndWallRef.current = 0;
  }, []);

  const schedulePcmAudio = useCallback((base64Data: string) => {
    if (!soundEnabled) return;
    const ctx = playbackCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (speakingEndTimerRef.current !== null) {
      window.clearTimeout(speakingEndTimerRef.current);
      speakingEndTimerRef.current = null;
    }

    const pcm24 = base64ToInt16Float32(base64Data);
    if (pcm24.length === 0) return;

    const targetRate = ctx.sampleRate || 24000;
    const samples = targetRate === 24000 ? pcm24 : resampleLinear(pcm24, 24000, targetRate);

    const buffer = ctx.createBuffer(1, samples.length, targetRate);
    buffer.copyToChannel(new Float32Array(samples), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    // 100ms initial jitter cushion prevents micro-glitches / choppy playback on slower mobile CPUs
    if (nextStartTimeRef.current < now) {
      const cushion = activeSourcesRef.current.length === 0 ? 0.1 : 0.035;
      nextStartTimeRef.current = now + cushion;
    }

    const startTime = nextStartTimeRef.current;
    nextStartTimeRef.current = startTime + buffer.duration;
    lastPlaybackEndWallRef.current = Date.now() + Math.max(0, (nextStartTimeRef.current - now) * 1000);
    activeSourcesRef.current.push(source);

    if (statusRef.current !== 'speaking') {
      setStatus('speaking');
    }

    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0 && !isClosingRef.current) {
        if (speakingEndTimerRef.current !== null) {
          window.clearTimeout(speakingEndTimerRef.current);
        }
        speakingEndTimerRef.current = window.setTimeout(() => {
          speakingEndTimerRef.current = null;
          if (activeSourcesRef.current.length === 0 && !isClosingRef.current) {
            setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
          }
        }, 360);
      }
    };
    source.start(startTime);
  }, [soundEnabled]);

  const resumeAudioContexts = useCallback(() => {
    if (captureCtxRef.current?.state === 'suspended') {
      captureCtxRef.current.resume().catch(() => {});
    }
    if (playbackCtxRef.current?.state === 'suspended') {
      playbackCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const teardownCaptureNodes = useCallback(() => {
    micRmsRef.current = 0;
    isVoicePassingRef.current = false;
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {}
      workletNodeRef.current = null;
    }
    if (workletUrlRef.current) {
      try {
        URL.revokeObjectURL(workletUrlRef.current);
      } catch {}
      workletUrlRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (dspChainRef.current) {
      try {
        dspChainRef.current.cleanup();
      } catch {}
      dspChainRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {}
      silentGainRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {}
      sourceNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const cleanupSession = useCallback((keepWarmStream = false) => {
    isClosingRef.current = !keepWarmStream;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (calibrationTimerRef.current !== null) {
      window.clearTimeout(calibrationTimerRef.current);
      calibrationTimerRef.current = null;
    }
    calibrationCollectorRef.current = { phase: 'idle', silenceSamples: [], speechSamples: [] };
    setCalibrationStep('idle');
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
    stopPlaybackQueue();
    if (!keepWarmStream) {
      teardownCaptureNodes();
      if (captureCtxRef.current) {
        captureCtxRef.current.close().catch(() => {});
        captureCtxRef.current = null;
      }
    }
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      try {
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onerror = null;
        oldWs.onclose = null;
        if (oldWs.readyState === WebSocket.OPEN) {
          oldWs.send(JSON.stringify({ type: 'audio_end' }));
        }
        oldWs.close();
      } catch {}
    }
  }, [stopPlaybackQueue, teardownCaptureNodes]);

  const sendAudioFrame = useCallback((inputData: Float32Array, sampleRate: number) => {
    if (isClosingRef.current || isMutedRef.current) {
      micRmsRef.current = 0;
      isVoicePassingRef.current = false;
      setGateBadgeState('muted');
      return;
    }

    let sumSq = 0;
    for (let i = 0; i < inputData.length; i++) {
      sumSq += inputData[i] * inputData[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, inputData.length));
    micRmsRef.current = rms;

    // During guided 2-step calibration, measure raw/conditioned energy locally without triggering Gemini Live
    const cal = calibrationCollectorRef.current;
    if (cal.phase === 'silence') {
      cal.silenceSamples.push(rms);
      return;
    }
    if (cal.phase === 'speech') {
      cal.speechSamples.push(rms);
      return;
    }

    const activeWs = wsRef.current;
    if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;

    const isPlaybackActive =
      activeSourcesRef.current.length > 0 || Date.now() < lastPlaybackEndWallRef.current + 220;

    const chain = dspChainRef.current;
    const speechBandRatio = chain
      ? measureSpeechBandRatio(chain.analyser, chain.freqBins, sampleRate)
      : 1;

    const gateResult = evaluatePrimaryVoiceGate({
      state: gateStateRef.current,
      frame: inputData,
      rms,
      speechBandRatio,
      isPlaybackActive,
      prefs: micPrefsRef.current,
    });

    isVoicePassingRef.current = gateResult.allowAudio;
    setGateBadgeState((prev) => {
      const next = gateResult.allowAudio
        ? 'voice'
        : gateResult.reason === 'playback_echo_blocked'
          ? 'echo'
          : 'blocked';
      return prev === next ? prev : next;
    });

    if (gateResult.allowAudio) {
      try {
        if (gateResult.sendPreRoll && gateResult.sendPreRoll.length > 0) {
          const preResampled =
            sampleRate === 16000
              ? gateResult.sendPreRoll
              : resampleLinear(gateResult.sendPreRoll, sampleRate, 16000);
          activeWs.send(JSON.stringify({ type: 'audio', data: floatToInt16Base64(preResampled) }));
        }
        const resampled =
          sampleRate === 16000 ? inputData : resampleLinear(inputData, sampleRate, 16000);
        activeWs.send(JSON.stringify({ type: 'audio', data: floatToInt16Base64(resampled) }));
      } catch {}
    } else if (gateResult.emitStreamEnd) {
      try {
        activeWs.send(JSON.stringify({ type: 'audio_end' }));
      } catch {}
    }
  }, []);

  const attachMicrophonePipeline = useCallback(
    async (captureCtx: AudioContext, deviceId: string, disableAgc: boolean, mySeq: number) => {
      teardownCaptureNodes();
      gateStateRef.current = createInitialGateState(
        micPrefsRef.current.calibrations[deviceId || 'default']?.noiseFloorRms ?? 0.008
      );

      const audioConstraints: MediaTrackConstraints = {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: !disableAgc,
      };
      if (deviceId) {
        audioConstraints.deviceId = { exact: deviceId };
      }

      let stream: MediaStream;
      const existingTrack = streamRef.current?.getAudioTracks?.()[0];
      const canReuseWarmStream =
        existingTrack &&
        existingTrack.readyState === 'live' &&
        !deviceId;
      if (canReuseWarmStream && streamRef.current) {
        stream = streamRef.current;
      } else {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        } catch (err: any) {
          // Fallback to default device if a previously saved USB/Bluetooth headset was disconnected
          if (deviceId && (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')) {
            delete audioConstraints.deviceId;
            stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
            setMicPrefs((prev) => ({ ...prev, selectedDeviceId: '' }));
          } else {
            throw err;
          }
        }
      }

      if (isClosingRef.current || mySeq !== sessionSeqRef.current) {
        if (!canReuseWarmStream) {
          stream.getTracks().forEach((t) => t.stop());
        }
        return;
      }

      setMicPermission('granted');
      streamRef.current = stream;
      // Refresh device labels now that microphone permission has been granted
      void listAudioInputDevices().then(setAudioDevices);
      await captureCtx.resume().catch(() => {});

      const chain = createVoiceConditioningChain(captureCtx, stream);
      dspChainRef.current = chain;
      sourceNodeRef.current = chain.inputSource;

      const silentGain = captureCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      let workletAttached = false;
      if (captureCtx.audioWorklet) {
        try {
          const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          workletUrlRef.current = blobUrl;
          await Promise.race([
            captureCtx.audioWorklet.addModule(blobUrl),
            new Promise((_, reject) => setTimeout(() => reject(new Error('AudioWorklet timeout')), 2200)),
          ]);
          if (isClosingRef.current || mySeq !== sessionSeqRef.current) return;
          const workletNode = new AudioWorkletNode(captureCtx, 'morph-pcm-capture');
          workletNode.port.onmessage = (ev) => {
            if (ev.data instanceof Float32Array) {
              sendAudioFrame(ev.data, captureCtx.sampleRate);
            }
          };
          chain.outputNode.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(captureCtx.destination);
          workletNodeRef.current = workletNode;
          workletAttached = true;
        } catch (wErr) {
          if (workletUrlRef.current) {
            try {
              URL.revokeObjectURL(workletUrlRef.current);
            } catch {}
            workletUrlRef.current = null;
          }
          console.info('[FloatingVoiceWidget] AudioWorklet fallback to ScriptProcessor:', wErr);
        }
      }

      if (!workletAttached) {
        const processor = captureCtx.createScriptProcessor(1024, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (ev) => {
          sendAudioFrame(ev.inputBuffer.getChannelData(0), captureCtx.sampleRate);
        };
        chain.outputNode.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(captureCtx.destination);
      }
    },
    [sendAudioFrame, teardownCaptureNodes]
  );

  const startVoiceSession = useCallback(async (isAutoReconnect = false) => {
    const keepWarm = isAutoReconnect && Boolean(streamRef.current?.getAudioTracks?.().some((t) => t.readyState === 'live'));
    cleanupSession(keepWarm);
    const mySeq = ++sessionSeqRef.current;
    isClosingRef.current = false;
    setErrorMessage(null);
    if (!isAutoReconnect) {
      reconnectAttemptsRef.current = 0;
      setReconnectCount(0);
    }
    setStatus('connecting');
    setUserTranscript('');
    setAssistantTranscript('');
    setActiveToolLabel(null);

    try {
      if (microphonePermission === 'block') {
        setMicPermission('denied');
        setStatus('error');
        setErrorMessage(getMicrophoneBlockedMessage());
        setIsMenuOpen(true);
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('O navegador atual não suporta acesso ao microfone.');
      }

      // Query microphone permission immediately so UI reflects 'prompt'/'denied' without delay
      if (navigator.permissions?.query) {
        try {
          const pStatus = await navigator.permissions.query({ name: 'microphone' as PermissionName });
          permStatusRef.current = pStatus;
          setMicPermission(pStatus.state as MicPermissionState);
          pStatus.onchange = () => {
            setMicPermission(pStatus.state as MicPermissionState);
          };
          if (pStatus.state === 'prompt') {
            setStatus('permission');
          } else if (pStatus.state === 'denied') {
            setStatus('error');
            setErrorMessage(
              'Permissão do microfone bloqueada no navegador. Clica no ícone de cadeado na barra de endereço e permite o microfone.'
            );
            return;
          }
        } catch {}
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Este navegador não suporta Web Audio API.');
      }

      const createAudioContextSafe = (preferredRate: number): AudioContext => {
        try {
          return new AudioCtx({ sampleRate: preferredRate });
        } catch {
          return new AudioCtx();
        }
      };

      const captureCtx = keepWarm && captureCtxRef.current ? captureCtxRef.current : createAudioContextSafe(16000);
      const playbackCtx = createAudioContextSafe(24000);
      captureCtxRef.current = captureCtx;
      playbackCtxRef.current = playbackCtx;
      void captureCtx.resume().catch(() => {});
      void playbackCtx.resume().catch(() => {});
      nextStartTimeRef.current = playbackCtx.currentTime;

      const currentPrefs = micPrefsRef.current;

      // Start WebSocket connection in PARALLEL with microphone permission & pipeline setup
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let tz = '';
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {}

      const wsUrl = `${proto}//${window.location.host}/api/live/voice?sessionId=${encodeURIComponent(
        sessionId
      )}&voice=${encodeURIComponent(voiceProfile || 'Aoede')}&strict=${
        currentPrefs.strictConfirmationMode ? '1' : '0'
      }${tz ? `&tz=${encodeURIComponent(tz)}` : ''}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const micPipelinePromise = keepWarm && (workletNodeRef.current || processorRef.current)
        ? Promise.resolve()
        : attachMicrophonePipeline(
            captureCtx,
            currentPrefs.selectedDeviceId,
            currentPrefs.disableAgc,
            mySeq
          ).catch((micErr: any) => {
            if (isClosingRef.current || mySeq !== sessionSeqRef.current) return;
            const msg = String(micErr?.message || micErr || '').toLowerCase();
            if (msg.includes('permission') || msg.includes('notallowed') || msg.includes('denied')) {
              setMicPermission('denied');
              setStatus('error');
              setErrorMessage('Permissão do microfone recusada. Autoriza o microfone no navegador para ativar a voz contínua.');
            } else if (msg.includes('notfound') || msg.includes('requested device not found')) {
              setStatus('error');
              setErrorMessage('Nenhum microfone detetado neste dispositivo.');
            } else {
              setStatus('error');
              setErrorMessage(String(micErr?.message || 'Não foi possível iniciar o microfone.'));
            }
          });

      void micPipelinePromise;

      connectTimeoutRef.current = window.setTimeout(() => {
        connectTimeoutRef.current = null;
        if (
          !isClosingRef.current &&
          mySeq === sessionSeqRef.current &&
          (statusRef.current === 'connecting' || statusRef.current === 'permission')
        ) {
          if (statusRef.current === 'permission') {
            setErrorMessage('Ainda a aguardar permissão do microfone. Aceita o pop-up do navegador para falar.');
            return;
          }
          setStatus('error');
          setErrorMessage('Tempo limite excedido ao ligar ao servidor de voz. Clica em Reconectar.');
          try {
            ws.close();
          } catch {}
        }
      }, 15000);

      ws.onopen = () => {
        if (isClosingRef.current || mySeq !== sessionSeqRef.current) {
          ws.close();
          return;
        }
      };

      ws.onmessage = (event) => {
        if (isClosingRef.current || mySeq !== sessionSeqRef.current) return;
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'connected') {
            if (connectTimeoutRef.current !== null) {
              window.clearTimeout(connectTimeoutRef.current);
              connectTimeoutRef.current = null;
            }
            reconnectAttemptsRef.current = 0;
            setReconnectCount(0);
            setStatus((prev) =>
              prev === 'permission' && micPermissionRef.current === 'prompt' ? 'permission' : 'listening'
            );
            setErrorMessage(null);
            try {
              const compact = messagesRef.current.slice(-14).map((m) => ({
                role: m.role,
                content: (m.content || m.browsing?.statusText || '').slice(0, 500),
                timestamp: m.timestamp,
              }));
              ws.send(JSON.stringify({ type: 'chat_sync', messages: compact }));
              const wsToken = getWorkspaceAccessToken();
              if (wsToken) {
                ws.send(JSON.stringify({ type: 'workspace_token', token: wsToken }));
              }
            } catch {}
          } else if (msg.type === 'audio' && typeof msg.data === 'string') {
            schedulePcmAudio(msg.data);
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
            setStatus('listening');
          } else if (msg.type === 'turn_complete') {
            setActiveToolLabel(null);
            if (activeSourcesRef.current.length === 0) {
              setStatus('listening');
            }
          } else if (msg.type === 'transcript') {
            const txt = String(msg.text || '');
            if (msg.role === 'user') {
              setUserTranscript(txt);
            } else {
              setAssistantTranscript((prev) =>
                prev.length > 260 ? txt : (prev ? `${prev} ${txt}` : txt).trim()
              );
            }
          } else if (msg.type === 'tool_status') {
            if (msg.status === 'running') {
              setStatus('executing');
              const labels: Record<string, string> = {
                start_agent_task: 'A iniciar missão no navegador...',
                confirm_or_resume_task: 'A aplicar confirmação...',
                get_visible_browser_context: 'A ler página aberta...',
                browser_navigate: 'A abrir plataforma...',
                browser_click_element: 'A clicar na página...',
                browser_type_text: 'A preencher campo...',
                browser_scroll_or_back: 'A controlar visualização...',
                stop_agent_task: 'A parar execução...',
                open_visualizar_panel: 'A abrir Navegador...',
                get_chat_context: 'A ler histórico do chat...',
                post_to_chat: 'A escrever no chat...',
                open_global_input_popup: 'A pedir credenciais no pop-up...',
                update_or_submit_global_popup: 'A aplicar dados ditados...',
                fill_form_and_submit: 'A preencher formulário...',
                generate_image: 'A gerar imagem...',
                background_platform_action: 'A operar em segundo plano...',
                workspace_read_service: 'A consultar Conta Google...',
                workspace_propose_action: 'A preparar confirmação Google...',
                summarize_active_page: 'A resumir página aberta...',
                compare_tabs: 'A comparar dados entre abas...',
                run_shortcut_playbook: 'A executar fluxo...',
                launch_background_tabs: 'A operar abas em segundo plano...',
                list_background_tabs_status: 'A verificar abas em fundo...',
                save_user_credential: 'A guardar conta no cofre cifrado...',
                autofill_current_tab: 'A preencher conta do cofre...',
                create_code_studio_project: 'A programar projeto no Estúdio...',
                control_app_ui: 'A controlar interface da aplicação...',
              };
              setActiveToolLabel(labels[msg.tool] || 'A agir no navegador...');
            } else {
              setActiveToolLabel(null);
            }
          } else if (msg.type === 'voice_run_started' && msg.runId && msg.objective) {
            callbacksRef.current.onVoiceRunStarted(msg.runId, msg.objective);
          } else if (msg.type === 'browser_sync' && msg.observation) {
            callbacksRef.current.onBrowserSync(msg.observation);
          } else if (msg.type === 'confirm_sync' && msg.requestId) {
            callbacksRef.current.onConfirmSync(msg.requestId, Boolean(msg.approved));
          } else if (msg.type === 'resume_sync' && msg.requestId) {
            callbacksRef.current.onResumeSync(msg.requestId, msg.action || 'continue');
          } else if (msg.type === 'agent_stopped') {
            callbacksRef.current.onAgentStopped();
          } else if (msg.type === 'agent_pause_notice') {
            setActiveToolLabel(msg.title || 'Pausa: responde no ecrã');
          } else if (msg.type === 'ui_visualizar') {
            callbacksRef.current.onSetVisualizarOpen(Boolean(msg.open));
          } else if (msg.type === 'ui_control' && (msg.control || msg.data)) {
            callbacksRef.current.onUiControl?.((msg.control || msg.data) as UiControlPayload);
          } else if (msg.type === 'chat_post' && msg.message) {
            callbacksRef.current.onPostToChat(String(msg.message));
          } else if (msg.type === 'chat_image' && msg.image) {
            callbacksRef.current.onGeneratedImage?.(msg.image as GeneratedImageData, msg.message ? String(msg.message) : undefined);
          } else if (msg.type === 'global_popup_open' && msg.request) {
            callbacksRef.current.onOpenGlobalPopup(msg.request as GlobalPopupRequest);
          } else if (msg.type === 'global_popup_update' && msg.fields) {
            callbacksRef.current.onUpdateGlobalPopup(msg.fields, Boolean(msg.submit));
          } else if (msg.type === 'workspace_confirm_open' && msg.request) {
            callbacksRef.current.onWorkspaceConfirmRequest?.(msg.request as WorkspaceConfirmPayload);
          } else if (msg.type === 'workspace_auth_required') {
            callbacksRef.current.onWorkspaceAuthRequired?.();
          } else if (msg.type === 'background_tabs_update' && Array.isArray(msg.tasks)) {
            callbacksRef.current.onBackgroundTabsUpdate?.(msg.tasks as BackgroundTabTask[]);
          } else if (msg.type === 'autofill_confirm_required' && msg.request) {
            callbacksRef.current.onAutofillConfirmRequired?.(msg.request as AutofillConfirmRequest);
          } else if (msg.type === 'vault_credential_saved' && msg.meta && msg.envelope) {
            callbacksRef.current.onVaultCredentialSaved?.({ meta: msg.meta, envelope: msg.envelope });
          } else if (msg.type === 'session_vault_sync_needed') {
            callbacksRef.current.onSessionSyncNeeded?.(msg.reason);
          } else if (msg.type === 'studio_project_created' && msg.project) {
            callbacksRef.current.onStudioProjectCreated?.(msg.project as CodeProject);
          } else if (msg.type === 'error') {
            setStatus('error');
            setErrorMessage(String(msg.message || 'Erro na ligação Gemini Live Voice.'));
          } else if (msg.type === 'closed') {
            if (!isClosingRef.current && mySeq === sessionSeqRef.current) {
              setStatus('error');
              setErrorMessage(String(msg.reason || 'A sessão de voz foi encerrada. Clica em Reconectar para continuar.'));
            }
          }
        } catch (err) {
          console.warn('[FloatingVoiceWidget] Error parsing WS message:', err);
        }
      };

      ws.onerror = () => {
        if (!isClosingRef.current && mySeq === sessionSeqRef.current) {
          setStatus('error');
          setErrorMessage('Falha na ligação WebSocket com o servidor de voz. Verifica a rede e clica em Reconectar.');
        }
      };

      ws.onclose = (ev) => {
        if (!isClosingRef.current && mySeq === sessionSeqRef.current) {
          if (continuousModeRef.current && reconnectAttemptsRef.current < 3 && ev?.code !== 1000) {
            reconnectAttemptsRef.current += 1;
            setReconnectCount(reconnectAttemptsRef.current);
            setStatus('connecting');
            setErrorMessage(null);
            const delayMs = 900 * reconnectAttemptsRef.current;
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              if (!isClosingRef.current && mySeq === sessionSeqRef.current) {
                void startVoiceSession(true);
              }
            }, delayMs);
            return;
          }
          setStatus((prev) => {
            if (prev === 'error') return 'error';
            setErrorMessage(
              ev?.reason
                ? `Ligação de voz terminada: ${ev.reason}`
                : 'A ligação de voz foi interrompida. Clica em Reconectar.'
            );
            return 'error';
          });
        }
      };

    } catch (err: any) {
      if (mySeq !== sessionSeqRef.current) return;
      setStatus('error');
      const msg = String(err?.message || err || '');
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setErrorMessage('Permissão do microfone recusada. Autoriza o microfone no navegador para conversar por voz.');
      } else if (msg.toLowerCase().includes('notfound') || msg.toLowerCase().includes('requested device not found')) {
        setErrorMessage('Nenhum microfone detetado neste dispositivo.');
      } else {
        setErrorMessage(msg || 'Não foi possível iniciar o modo de voz.');
      }
    }
  }, [attachMicrophonePipeline, cleanupSession, sessionId, voiceProfile, microphonePermission]);

  const handleSelectMicDevice = useCallback(
    async (nextDeviceId: string) => {
      const updated: VoiceMicPreferences = { ...micPrefsRef.current, selectedDeviceId: nextDeviceId };
      setMicPrefs(updated);
      setCalibrationSummary(null);
      if (microphonePermission === 'block') {
        setErrorMessage(getMicrophoneBlockedMessage());
        return;
      }
      if (captureCtxRef.current && !isClosingRef.current) {
        try {
          await attachMicrophonePipeline(
            captureCtxRef.current,
            nextDeviceId,
            updated.disableAgc,
            sessionSeqRef.current
          );
        } catch (err: any) {
          setErrorMessage(err?.message || 'Não foi possível alternar para este microfone.');
        }
      }
    },
    [attachMicrophonePipeline, microphonePermission]
  );

  const handleToggleDisableAgc = useCallback(
    async (nextDisableAgc: boolean) => {
      const updated: VoiceMicPreferences = { ...micPrefsRef.current, disableAgc: nextDisableAgc };
      setMicPrefs(updated);
      if (captureCtxRef.current && !isClosingRef.current) {
        try {
          await attachMicrophonePipeline(
            captureCtxRef.current,
            updated.selectedDeviceId,
            nextDisableAgc,
            sessionSeqRef.current
          );
        } catch {}
      }
    },
    [attachMicrophonePipeline]
  );

  const handleStartCalibration = useCallback(() => {
    if (calibrationTimerRef.current !== null) {
      window.clearTimeout(calibrationTimerRef.current);
      calibrationTimerRef.current = null;
    }
    if (isMutedRef.current) {
      setIsMuted(false);
    }
    stopPlaybackQueue();
    setCalibrationSummary(null);
    calibrationCollectorRef.current = { phase: 'silence', silenceSamples: [], speechSamples: [] };
    setCalibrationStep('silence');

    calibrationTimerRef.current = window.setTimeout(() => {
      calibrationCollectorRef.current.phase = 'speech';
      setCalibrationStep('speech');

      calibrationTimerRef.current = window.setTimeout(() => {
        const col = calibrationCollectorRef.current;
        const silenceSorted = [...col.silenceSamples].sort((a, b) => a - b);
        const speechSorted = [...col.speechSamples].sort((a, b) => a - b);

        const noiseFloorRms =
          silenceSorted.length > 0
            ? silenceSorted[Math.min(silenceSorted.length - 1, Math.floor(silenceSorted.length * 0.85))]
            : 0.008;
        const primaryVoiceRms =
          speechSorted.length > 0
            ? speechSorted[Math.min(speechSorted.length - 1, Math.floor(speechSorted.length * 0.78))]
            : Math.max(noiseFloorRms + 0.03, 0.055);

        calibrationCollectorRef.current = { phase: 'idle', silenceSamples: [], speechSamples: [] };
        calibrationTimerRef.current = null;

        const key = micPrefsRef.current.selectedDeviceId || 'default';
        const computedThreshold = computeCalibratedThreshold(
          noiseFloorRms,
          primaryVoiceRms,
          micPrefsRef.current.rigorLevel
        );

        setMicPrefs((prev) => ({
          ...prev,
          calibrations: {
            ...prev.calibrations,
            [key]: {
              noiseFloorRms,
              primaryVoiceRms,
              gateThreshold: computedThreshold,
              updatedAt: Date.now(),
            },
          },
        }));
        gateStateRef.current = createInitialGateState(noiseFloorRms);
        setCalibrationStep('done');
        setCalibrationSummary(
          `Calibrado: ruído ${normalizeRmsToPercent(noiseFloorRms)}% · voz ${normalizeRmsToPercent(
            primaryVoiceRms
          )}% · corte ${normalizeRmsToPercent(computedThreshold)}%`
        );
      }, 2200);
    }, 1500);
  }, [stopPlaybackQueue]);

  const handleToggleStrictConfirmation = useCallback((nextStrict: boolean) => {
    setMicPrefs((prev) => ({ ...prev, strictConfirmationMode: nextStrict }));
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'voice_filter_config', strictMode: nextStrict }));
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (isOpen && microphonePermission === 'block') {
      sessionSeqRef.current += 1;
      cleanupSession(false);
      setMicPermission('denied');
      setStatus('error');
      setErrorMessage(getMicrophoneBlockedMessage());
      setIsMenuOpen(true);
    }
  }, [isOpen, microphonePermission, cleanupSession]);

  useEffect(() => {
    if (!soundEnabled) {
      stopPlaybackQueue();
    }
  }, [soundEnabled, stopPlaybackQueue]);

  useEffect(() => {
    if (isOpen) {
      startVoiceSession();
      return () => {
        sessionSeqRef.current += 1;
        cleanupSession();
      };
    } else {
      sessionSeqRef.current += 1;
      cleanupSession();
      setStatus('idle');
    }
    // Intentionally only start/stop on isOpen or sessionId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sessionId]);

  if (!isOpen) return null;

  const isWaitingForUser = agentState === 'WAITING_FOR_USER';

  const statusLabel = (() => {
    if (status === 'permission') return 'A aguardar permissão do microfone...';
    if (status === 'connecting') {
      return reconnectCount > 0
        ? `A reconectar voz (${reconnectCount}/3)...`
        : 'A ligar voz em direto...';
    }
    if (status === 'error') return 'Ligação interrompida';
    if (status === 'idle') return 'Modo voz inativo';
    if (activeToolLabel) return activeToolLabel;
    if (isWaitingForUser) return 'Pausa: responde ou preenche';
    if (status === 'speaking') return 'A falar...';
    if (status === 'executing') return 'A executar no navegador...';
    if (isMuted) return 'Microfone silenciado (em espera)';
    if (continuousMode) return 'A ouvir em segundo plano...';
    if (isBrowserOpen) return 'Ponte ativa com Navegador';
    return 'A ouvir-te...';
  })();

  const handleCloseWidget = () => {
    setIsMenuOpen(false);
    setShowAudioDrawer(false);
    setShowTranscript(false);
    cleanupSession(false);
    onClose();
  };

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    resumeAudioContexts();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: orbPos.x,
      originY: orbPos.y,
      moved: false,
    };
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      const next = clampOrbPos(drag.originX + dx, drag.originY + dy);
      setOrbPos(next);
    }
  };

  const handleOrbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (drag.moved) {
      try {
        window.localStorage.setItem(ORB_POS_KEY, JSON.stringify(orbPos));
      } catch {}
    } else {
      setIsMenuOpen((prev) => {
        if (prev) setShowAudioDrawer(false);
        return !prev;
      });
    }
  };

  const isNeuralActive = status === 'speaking' || status === 'connecting' || status === 'executing';
  const synapsePathClass = isNeuralActive ? 'morph-synapse-path-fast' : 'morph-synapse-path';
  const activeThresholdPct = normalizeRmsToPercent(getActiveThreshold(micPrefs));

  // Position the click-revealed controls on whichever side has more space
  const openAbove = typeof window === 'undefined' ? true : orbPos.y > 260;
  const alignRight = typeof window === 'undefined' ? true : orbPos.x > window.innerWidth / 2 - ORB_SIZE / 2;

  return (
    <div
      ref={orbContainerRef}
      style={{ left: `${orbPos.x}px`, top: `${orbPos.y}px`, touchAction: 'none' }}
      className="fixed z-[9999] select-none"
      role="dialog"
      aria-label="Assistente de voz flutuante"
    >
      {/* Pure draggable brain sphere — nothing else around it until clicked */}
      <button
        type="button"
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={handleOrbPointerUp}
        onPointerCancel={() => {
          dragStateRef.current = null;
        }}
        data-testid="voice-brain-orb"
        aria-label={`${statusLabel}. Clica para abrir controlos ou arrasta para mover.`}
        aria-expanded={isMenuOpen}
        title={`${statusLabel} · Clica para controlos · Arrasta para mover`}
        className="relative flex items-center justify-center w-[76px] h-[76px] rounded-full cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {/* Voice-Reactive Outer Halo Ring */}
        <div
          ref={orbRingRef}
          className={`absolute inset-0 rounded-full transition-transform duration-75 pointer-events-none ${
            status === 'error'
              ? 'bg-rose-500/30 shadow-[0_0_28px_rgba(244,63,94,0.55)]'
              : status === 'speaking'
              ? 'bg-sky-400/35 shadow-[0_0_38px_rgba(56,189,248,0.65)]'
              : isMuted
              ? 'bg-slate-600/20'
              : 'bg-blue-500/30 shadow-[0_0_32px_rgba(37,99,235,0.55)]'
          }`}
        />

        {/* Ambient Secondary Glow */}
        <div
          className={`absolute inset-1.5 rounded-full morph-blue-halo pointer-events-none ${
            status === 'error'
              ? 'bg-rose-500/25'
              : isMuted
              ? 'bg-slate-500/10'
              : 'bg-gradient-to-tr from-blue-600/40 via-sky-400/30 to-indigo-500/35'
          }`}
        />

        {/* Central Glowing Brain Sphere */}
        <div
          className={`relative w-[68px] h-[68px] rounded-full flex items-center justify-center border shadow-2xl pointer-events-none transition-colors ${
            status === 'error'
              ? 'bg-rose-950/95 border-rose-400/80 text-rose-200'
              : isMuted
              ? 'bg-[#111827]/95 border-slate-500/70 text-slate-300'
              : 'bg-gradient-to-br from-[#081533] via-[#0e2a61] to-[#050d20] border-sky-400/70 shadow-[0_0_28px_rgba(56,189,248,0.55)]'
          }`}
        >
          {status === 'error' ? (
            <AlertTriangle className="w-7 h-7 text-rose-400" />
          ) : (
            <svg
              viewBox="0 0 64 64"
              className={`w-11 h-11 ${isMuted ? 'opacity-45' : 'morph-brain-breathe'}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="morphBrainStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#93c5fd" />
                  <stop offset="50%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#3b82f6" />
                </linearGradient>
                <radialGradient id="morphBrainGlow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.12" />
                </radialGradient>
              </defs>
              <path
                d="M31 13c-4.5-3.2-12-1.8-15.2 3.2-4.6 1.4-7.8 6-7.3 11.1-2.5 3.4-2.3 8.5.7 11.7.4 4.9 4.5 9 9.6 9.5 2.4 2.5 6.3 3.4 9.7 2.2 1-.4 1.9-1 2.5-1.7V13zm2 0v36c.6.7 1.5 1.3 2.5 1.7 3.4 1.2 7.3.3 9.7-2.2 5.1-.5 9.2-4.6 9.6-9.5 3-3.2 3.2-8.3.7-11.7.5-5.1-2.7-9.7-7.3-11.1C45 11.2 37.5 9.8 33 13z"
                fill="url(#morphBrainGlow)"
                stroke="url(#morphBrainStroke)"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <path
                d="M32 14v35"
                stroke="#93c5fd"
                strokeWidth="1.5"
                strokeOpacity="0.6"
                strokeLinecap="round"
              />
              <path
                d="M19 22c3.5 0 5.5 2.5 5 5.5M14.5 32c3.8-.8 7 .8 8 4M20.5 42c3.2-1 5.8-.3 7.5 2M45 22c-3.5 0-5.5 2.5-5 5.5M49.5 32c-3.8-.8-7 .8-8 4M43.5 42c-3.2-1-5.8-.3-7.5 2"
                fill="none"
                stroke="#3b82f6"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeOpacity="0.7"
              />
              <path
                d="M17 24c4.5 1 7.5 4 9.5 8.5s5 7.5 11 7.5 8-3.5 10.5-8"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="1.9"
                strokeLinecap="round"
                className={isMuted ? '' : synapsePathClass}
              />
              <path
                d="M47 24c-4.5 1-8 4-10 8.5s-5 7.5-10.5 7.5-7.5-3.5-9.5-7.5"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="1.7"
                strokeLinecap="round"
                className={isMuted ? '' : synapsePathClass}
              />
              <path
                d="M23 18c2.5 3 6.5 4.5 9 4.5s6.5-1.5 9-4.5"
                fill="none"
                stroke="#bae6fd"
                strokeWidth="1.6"
                strokeLinecap="round"
                className={isMuted ? '' : synapsePathClass}
              />
              <circle cx="21" cy="24" r="2.2" fill="#bae6fd" className={isMuted ? '' : 'morph-neuron-node-1'} />
              <circle cx="43" cy="24" r="2.2" fill="#7dd3fc" className={isMuted ? '' : 'morph-neuron-node-2'} />
              <circle cx="32" cy="31" r="2.5" fill="#e0f2fe" className={isMuted ? '' : 'morph-neuron-node-3'} />
              <circle cx="19" cy="36" r="2" fill="#60a5fa" className={isMuted ? '' : 'morph-neuron-node-2'} />
              <circle cx="45" cy="36" r="2" fill="#60a5fa" className={isMuted ? '' : 'morph-neuron-node-1'} />
              <circle cx="25" cy="43" r="1.9" fill="#93c5fd" className={isMuted ? '' : 'morph-neuron-node-3'} />
              <circle cx="39" cy="43" r="1.9" fill="#93c5fd" className={isMuted ? '' : 'morph-neuron-node-1'} />
            </svg>
          )}

          {/* Tiny state dot only when connecting/speaking/muted */}
          {(status === 'connecting' || status === 'executing') && (
            <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-blue-600 border border-blue-200 flex items-center justify-center shadow">
              <Loader2 className="w-3 h-3 text-white animate-spin" />
            </span>
          )}
          {status === 'speaking' && (
            <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-sky-400 border border-white flex items-center justify-center shadow">
              <Volume2 className="w-3 h-3 text-slate-950" />
            </span>
          )}
          {isMuted && status !== 'error' && (
            <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-amber-400 border border-white flex items-center justify-center shadow">
              <MicOff className="w-3 h-3 text-slate-950" />
            </span>
          )}
        </div>
      </button>

      {/* Controls revealed ONLY when the user clicks on the brain sphere */}
      {isMenuOpen && (
        <div
          className={`absolute ${openAbove ? 'bottom-full mb-3' : 'top-full mt-3'} ${
            alignRight ? 'right-0' : 'left-0'
          } flex flex-col gap-2 ${alignRight ? 'items-end' : 'items-start'}`}
        >
          {/* Compact icon action dock */}
          <div className="flex items-center gap-1.5 rounded-full bg-[#0c1426]/95 backdrop-blur-xl border border-blue-400/35 px-2.5 py-2 shadow-2xl">
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className={`p-2.5 rounded-full transition-colors cursor-pointer ${
                isMuted
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                  : 'bg-[#17233c] text-blue-100 hover:bg-[#213154]'
              }`}
              title={isMuted ? 'Retomar microfone' : 'Silenciar microfone'}
              aria-label={isMuted ? 'Retomar microfone' : 'Silenciar microfone'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className={`p-2.5 rounded-full transition-colors cursor-pointer ${
                showTranscript
                  ? 'bg-sky-600 text-white'
                  : 'bg-[#17233c] text-blue-100 hover:bg-[#213154]'
              }`}
              title={showTranscript ? 'Esconder legenda' : 'Mostrar legenda e estado'}
              aria-label={showTranscript ? 'Esconder legenda' : 'Mostrar legenda e estado'}
            >
              <MessageSquareText className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowAudioDrawer((v) => !v)}
              className={`p-2.5 rounded-full transition-colors cursor-pointer ${
                showAudioDrawer
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#17233c] text-blue-100 hover:bg-[#213154]'
              }`}
              title="Definições de microfone"
              aria-label="Definições de microfone"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {status === 'error' && (
              <button
                type="button"
                onClick={() => void startVoiceSession(false)}
                className="px-3 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Reconectar
              </button>
            )}

            <button
              type="button"
              onClick={handleCloseWidget}
              className="p-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
              title="Desligar voz"
              aria-label="Desligar voz"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>

          {/* Optional compact transcript / status card (only when toggled on or error occurred) */}
          {(showTranscript || status === 'error') && (
            <div className="w-[270px] rounded-2xl bg-[#0c1426]/95 backdrop-blur-xl border border-blue-400/30 p-3 shadow-2xl text-left space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span
                  className={
                    isWaitingForUser
                      ? 'text-amber-300'
                      : status === 'error'
                      ? 'text-rose-300'
                      : status === 'speaking'
                      ? 'text-sky-300'
                      : 'text-blue-200'
                  }
                >
                  {statusLabel}
                </span>
                <span className="text-[11px] tabular-nums text-slate-400">
                  {isMuted ? 'Mudo' : gateBadgeState === 'voice' ? `Voz ${meterPctLabel}%` : `${meterPctLabel}%`}
                </span>
              </div>
              <div className="relative h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={meterFillRef}
                  style={{ transform: 'scaleX(0)' }}
                  className={`h-full w-full origin-left ${
                    gateBadgeState === 'voice' ? 'bg-sky-400' : 'bg-blue-500/50'
                  }`}
                />
              </div>
              {errorMessage ? (
                <p className="text-xs text-rose-200 leading-relaxed">{errorMessage}</p>
              ) : assistantTranscript ? (
                <p className="text-xs text-white/95 leading-relaxed max-h-24 overflow-y-auto">{assistantTranscript}</p>
              ) : userTranscript ? (
                <p className="text-xs text-blue-200/90 italic leading-relaxed max-h-20 overflow-y-auto">“{userTranscript}”</p>
              ) : (
                <p className="text-xs text-slate-400">Podes falar normalmente em Português.</p>
              )}
            </div>
          )}

          {/* Optional compact mic settings drawer */}
          {showAudioDrawer && (
            <div className="w-[280px] rounded-2xl bg-[#090f1d]/95 backdrop-blur-xl border border-blue-400/30 p-3.5 shadow-2xl space-y-3 text-left max-h-[260px] overflow-y-auto">
              <div className="space-y-1">
                <label
                  htmlFor="morph-voice-mic-select"
                  className="block text-[11.5px] font-semibold text-slate-300"
                >
                  Microfone
                </label>
                <select
                  id="morph-voice-mic-select"
                  value={micPrefs.selectedDeviceId}
                  onChange={(e) => void handleSelectMicDevice(e.target.value)}
                  className="w-full rounded-lg bg-[#111a2e] border border-blue-500/25 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  <option value="">Padrão do Sistema</option>
                  {audioDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-slate-300">Sensibilidade</span>
                  <span className="tabular-nums text-sky-300">Corte {activeThresholdPct}%</span>
                </div>
                <div className="grid grid-cols-3 gap-1 bg-[#101829] p-1 rounded-lg border border-slate-800">
                  {([
                    { id: 'balanced', label: 'Alta' },
                    { id: 'strict', label: 'Média' },
                    { id: 'ultra', label: 'Baixa' },
                  ] as Array<{ id: VoiceRigorLevel; label: string }>).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMicPrefs((prev) => ({ ...prev, rigorLevel: opt.id }))}
                      className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        micPrefs.rigorLevel === opt.id
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={calibrationStep === 'silence' || calibrationStep === 'speech'}
                  onClick={handleStartCalibration}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-[#16223a] hover:bg-[#1e2f4f] border border-blue-400/30 text-xs font-semibold text-sky-200 cursor-pointer disabled:opacity-60"
                >
                  {calibrationStep === 'silence'
                    ? '1/2 Silêncio...'
                    : calibrationStep === 'speech'
                    ? '2/2 Fala agora...'
                    : 'Calibrar Mic'}
                </button>
                {micPrefs.calibrations[micPrefs.selectedDeviceId || 'default'] && (
                  <button
                    type="button"
                    onClick={() => {
                      const key = micPrefs.selectedDeviceId || 'default';
                      setMicPrefs((prev) => {
                        const nextCal = { ...prev.calibrations };
                        delete nextCal[key];
                        return { ...prev, calibrations: nextCal };
                      });
                      setCalibrationSummary(null);
                      setCalibrationStep('idle');
                    }}
                    className="p-1.5 rounded-lg bg-[#111a2e] border border-slate-700 text-slate-300 cursor-pointer"
                    title="Repor calibração"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {calibrationSummary && (
                <div className="flex items-center gap-1 text-[11px] text-emerald-300 tabular-nums">
                  <Check className="w-3 h-3 shrink-0" />
                  <span>{calibrationSummary}</span>
                </div>
              )}

              <div className="space-y-1.5 pt-1 border-t border-slate-800 text-[11.5px]">
                <label className="flex items-center justify-between gap-2 cursor-pointer text-slate-300">
                  <span>Ganho automático (AGC)</span>
                  <input
                    type="checkbox"
                    checked={!micPrefs.disableAgc}
                    onChange={(e) => void handleToggleDisableAgc(!e.target.checked)}
                    className="accent-blue-500 w-3.5 h-3.5 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer text-slate-300">
                  <span>Filtro anti-ruído rigoroso</span>
                  <input
                    type="checkbox"
                    checked={micPrefs.strictConfirmationMode}
                    onChange={(e) => handleToggleStrictConfirmation(e.target.checked)}
                    className="accent-blue-500 w-3.5 h-3.5 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
