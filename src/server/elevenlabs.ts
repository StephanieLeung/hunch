/**
 * ElevenLabs text-to-speech over plain fetch. No SDK, no imports, so the same
 * file runs in the worker (/api/coach/tts) and in Node
 * (scripts/generate-voice-lines.ts).
 *
 * The API key is always passed in by the caller (worker `env` or the script's
 * environment); it never appears in client code.
 */

/** Model for every line. Check `GET /v1/models` for anything newer and change it here only. */
export const ELEVENLABS_MODEL_ID = 'eleven_flash_v2_5'
export const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128'

/**
 * Delivery for every line: a calm, unhurried coach.
 * - speed: 1 = normal; 0.7–1.2 allowed. Slightly slower reads as relaxed.
 * - stability: higher = steadier, less dramatic swings in pitch and energy.
 * - similarity_boost: how closely to stick to the original voice (ElevenLabs default 0.75).
 * - style: style exaggeration; 0 keeps it natural.
 * Changing these regenerates every static line (the generator hashes them).
 */
export const VOICE_SETTINGS = {
  stability: 0.65,
  similarity_boost: 0.75,
  style: 0,
  speed: 0.9,
} as const

/** Longest text /api/coach/tts accepts; the intro and summary are 1–3 sentences. */
export const TTS_MAX_CHARS = 600

const API_BASE = 'https://api.elevenlabs.io/v1'
const TIMEOUT_MS = 20_000

export class ElevenLabsError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ElevenLabsError'
    this.status = status
  }
}

export interface SynthesizeOptions {
  apiKey: string
  voiceId: string
  text: string
  modelId?: string
}

/** Returns the mp3 bytes. Throws ElevenLabsError on a non-2xx response. */
export async function synthesizeSpeech({
  apiKey,
  voiceId,
  text,
  modelId = ELEVENLABS_MODEL_ID,
}: SynthesizeOptions): Promise<ArrayBuffer> {
  const url = `${API_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${ELEVENLABS_OUTPUT_FORMAT}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: modelId, voice_settings: VOICE_SETTINGS }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) {
    // ElevenLabs error bodies describe the problem (quota, bad voice ID) and never echo the key.
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    throw new ElevenLabsError(res.status, `ElevenLabs TTS failed (${res.status}): ${detail}`)
  }
  return res.arrayBuffer()
}
