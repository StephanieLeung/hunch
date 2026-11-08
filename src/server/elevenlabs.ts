/**
 * ElevenLabs text-to-speech via plain fetch with our own key.
 * Used for dynamic lines only (intro, summary); static lines are pre-generated.
 */

/** Model ID in one place. Check `GET /v1/models` for anything newer. */
export const ELEVENLABS_MODEL = 'eleven_flash_v2_5'
export const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128'
const ELEVENLABS_TIMEOUT_MS = 20_000

export function elevenLabsUrl(voiceId: string): string {
  return `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${ELEVENLABS_OUTPUT_FORMAT}`
}

export type TtsResult = { ok: true; audio: ReadableStream | null } | { ok: false; error: string }

/** Never throws. Errors are short and safe to log (no key, no headers). */
export async function textToSpeech(apiKey: string, voiceId: string, text: string): Promise<TtsResult> {
  let res: Response
  try {
    res = await fetch(elevenLabsUrl(voiceId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg', 'xi-api-key': apiKey },
      body: JSON.stringify({ text, model_id: ELEVENLABS_MODEL }),
      signal: AbortSignal.timeout(ELEVENLABS_TIMEOUT_MS),
    })
  } catch (err) {
    return { ok: false, error: `fetch failed (${err instanceof Error ? err.name : 'unknown'})` }
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    return { ok: false, error: `HTTP ${res.status}: ${detail.slice(0, 200)}` }
  }
  return { ok: true, audio: res.body }
}
