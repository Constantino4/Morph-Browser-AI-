import { GoogleGenAI } from '@google/genai';

const VALID_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
export type WorkshopVoiceName = (typeof VALID_VOICES)[number];

export interface WorkshopVoiceRequest {
  text: string;
  voice?: string;
  style?: string;
  language?: string;
}

export interface WorkshopVoiceResponse {
  audioDataUrl: string;
  voice: WorkshopVoiceName;
  text: string;
  mimeType: string;
}

// Dedicated v1beta client required for gemini-3.8-flash-lite-tts on @google/genai 3.x
let cachedAudioAi: GoogleGenAI | null = null;
function getAudioAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('Chave GEMINI_API_KEY não configurada no servidor.') as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  if (!cachedAudioAi) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

export async function generateWorkshopVoiceLine(req: WorkshopVoiceRequest): Promise<WorkshopVoiceResponse> {
  const text = String(req.text || '').trim().slice(0, 220);
  if (!text) {
    const err = new Error('Escreve uma frase curta para a personagem falar.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const requestedVoice = String(req.voice || 'Fenrir');
  const voice: WorkshopVoiceName = (VALID_VOICES as readonly string[]).includes(requestedVoice)
    ? (requestedVoice as WorkshopVoiceName)
    : 'Fenrir';

  const style = String(req.style || 'Energético e confiante, estilo herói de jogo de ação realista').trim().slice(0, 140);
  const language = req.language === 'pt-BR' ? 'pt-BR' : 'pt-PT';

  const audioAi = getAudioAi();
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language,
          voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('O gerador de voz não devolveu áudio desta vez. Tenta novamente.');
  }

  return {
    audioDataUrl: `data:audio/wav;base64,${audio.data}`,
    voice,
    text,
    mimeType: 'audio/wav',
  };
}
