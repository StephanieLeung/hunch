/**
 * Gemini via plain fetch with our own key (not the DeepSpace integration
 * proxy, which bills our credits). Structured JSON output only.
 */

/** Model ID in one place. Confirmed: our key can use it. */
export const GEMINI_MODEL = 'gemini-3.8-flash'
/**
 * Gemini 3+ only ("minimal" errors on 3.8 Flash). Remove it if GEMINI_MODEL
 * moves to a 2.x model, which rejects thinkingLevel.
 */
export const GEMINI_THINKING_LEVEL = 'low'
const GEMINI_TIMEOUT_MS = 20_000

export function geminiUrl(model: string = GEMINI_MODEL): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

export interface GeminiRequest {
  system: string
  user: string
  /** JSON Schema for the response, sent as `responseJsonSchema`. */
  schema: object
  maxOutputTokens: number
}

/** `text` is the model's raw JSON text; the caller parses and validates it. */
export type GeminiResult = { ok: true; text: string } | { ok: false; error: string }

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] }
    finishReason?: string
  }[]
  promptFeedback?: { blockReason?: string }
}

/** Never throws. Errors are short and safe to log (no key, no headers). */
export async function callGemini(apiKey: string, req: GeminiRequest): Promise<GeminiResult> {
  let res: Response
  try {
    res = await fetch(geminiUrl(), {
      method: 'POST',
      // Key in a header, never in the URL, so it can't end up in a logged URL.
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.user }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: req.schema,
          maxOutputTokens: req.maxOutputTokens,
          thinkingConfig: { thinkingLevel: GEMINI_THINKING_LEVEL },
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    })
  } catch (err) {
    return { ok: false, error: `fetch failed (${err instanceof Error ? err.name : 'unknown'})` }
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    return { ok: false, error: `HTTP ${res.status}: ${detail.slice(0, 200)}` }
  }

  let body: GeminiResponse
  try {
    body = (await res.json()) as GeminiResponse
  } catch {
    return { ok: false, error: 'response was not JSON' }
  }

  const candidate = body.candidates?.[0]
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
  if (!text) {
    const why = candidate?.finishReason ?? body.promptFeedback?.blockReason ?? 'unknown'
    return { ok: false, error: `empty response (${why})` }
  }
  return { ok: true, text }
}
