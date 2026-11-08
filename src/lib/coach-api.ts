/**
 * Typed client for /api/coach/*. Every call sends the signed-in user's JWT as
 * `Authorization: Bearer` (from DeepSpace's getAuthToken(), which caches and
 * refreshes it). The routes cost real money, so disable the button that
 * triggers a call while it's in flight.
 *
 * Types come from the server contract via `import type`, so no server code
 * ends up in the client bundle.
 */

import { getAuthToken } from 'deepspace'
import type {
  CoachErrorBody,
  IntroRequest,
  PlanRequest,
  PlanResponse,
  SummaryRequest,
  TextResponse,
} from '../server/coach-schemas'

export type {
  IntroRequest,
  Plan,
  PlanRequest,
  PlanResponse,
  PlanStretch,
  StretchResult,
  SummaryRequest,
  TextResponse,
} from '../server/coach-schemas'

export class CoachApiError extends Error {
  /** HTTP status; 401 with code 'signed_out' when there's no session at all. */
  readonly status: number
  /** Server error code, e.g. 'unauthorized', 'invalid_body', 'tts_failed'. */
  readonly code: string

  constructor(status: number, code: string) {
    super(`Coach API ${status}: ${code}`)
    this.name = 'CoachApiError'
    this.status = status
    this.code = code
  }
}

export interface CallOptions {
  /** Abort the request, e.g. when the component unmounts. */
  signal?: AbortSignal
}

async function post(path: string, body: unknown, opts?: CallOptions): Promise<Response> {
  const token = await getAuthToken()
  if (!token) throw new CoachApiError(401, 'signed_out')
  return fetch(`/api/coach/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: opts?.signal,
  })
}

async function errorFrom(res: Response): Promise<CoachApiError> {
  const data = (await res.json().catch(() => null)) as Partial<CoachErrorBody> | null
  return new CoachApiError(res.status, typeof data?.error === 'string' ? data.error : 'request_failed')
}

async function postJson<T>(path: string, body: unknown, opts?: CallOptions): Promise<T> {
  const res = await post(path, body, opts)
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as T
}

export const coachApi = {
  /** Personalized 4–5 stretch plan. Always resolves with a plan; `source: 'fallback'` if Gemini wasn't used. */
  plan: (req: PlanRequest, opts?: CallOptions) => postJson<PlanResponse>('plan', req, opts),

  /** Spoken session intro (1–2 sentences). */
  intro: (req: IntroRequest, opts?: CallOptions) => postJson<TextResponse>('intro', req, opts),

  /** Spoken end-of-session recap. */
  summary: (req: SummaryRequest, opts?: CallOptions) => postJson<TextResponse>('summary', req, opts),

  /**
   * ElevenLabs audio (audio/mpeg) for `text` (max TTS_MAX_CHARS, 600; longer text gets a 400).
   * Resolves `null` when TTS isn't configured (503): speak it with the browser voice instead.
   */
  async tts(text: string, opts?: CallOptions): Promise<Blob | null> {
    const res = await post('tts', { text }, opts)
    if (res.status === 503) return null
    if (!res.ok) throw await errorFrom(res)
    return res.blob()
  },
}
