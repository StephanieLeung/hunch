import { Hono } from 'hono'
import type { VerifyResult } from 'deepspace/worker'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppContext, Env } from '../../worker'
import type { PlanResponse, TextResponse } from './coach-schemas'
import { registerCoachRoutes, type CoachLimiters } from './coach-routes'
import { ELEVENLABS_MODEL_ID, VOICE_SETTINGS } from './elevenlabs'
import { GEMINI_MODEL } from './gemini'
import { createRateLimiter } from './rate-limit'
import { PLAN_STRETCH_IDS } from './stretch-library'
import { GEMINI_PLAN, PLAN_REQUEST, SUMMARY_REQUEST } from './test-fixtures'

const GEMINI_KEY = 'test-gemini-key'
const ELEVEN_KEY = 'test-eleven-key'
const VOICE_ID = 'voice-123'

const USER = { userId: 'user-1', claims: {} } as unknown as VerifyResult
const resolveAuth = vi.fn<(req: Request, env: Env) => Promise<VerifyResult | null>>()
const fetchMock = vi.fn<typeof fetch>()

/** A fresh app, so limiter counts carry across one test's requests only. */
function makeApp(limiters: Partial<CoachLimiters> = {}) {
  const app = new Hono<AppContext>()
  registerCoachRoutes(app, resolveAuth, limiters)
  return app
}

/** Allows `max` requests per key per minute. */
const limiter = (max: number) => createRateLimiter({ max, windowMs: 60_000, maxKeys: 100 })

function env(overrides: Partial<Env> = {}): Env {
  return { ...overrides } as Env
}

const ALL_KEYS = env({ GEMINI_API_KEY: GEMINI_KEY, ELEVENLABS_API_KEY: ELEVEN_KEY, ELEVENLABS_VOICE_ID: VOICE_ID })

/** The mocked resolveAuth decides who's calling; `ip` keys the guest limits. */
function postTo(app: Hono<AppContext>, path: string, body: unknown, e: Env = env(), ip = '203.0.113.7') {
  return app.request(
    `/api/coach/${path}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-jwt', 'CF-Connecting-IP': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    },
    e,
  )
}

function post(path: string, body: unknown, e: Env = env()) {
  return postTo(makeApp(), path, body, e)
}

/** A Gemini generateContent reply whose text part is `text`. */
function geminiReply(text: string, status = 200) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** An ElevenLabs reply. A new one per call: a Response body can only be read once. */
function audioReply() {
  return new Response(new Uint8Array([1]), { headers: { 'Content-Type': 'audio/mpeg' } })
}

const INTRO_REQUEST = { stretches: ['neck_tilt', 'chest_opener'], discomfortAreas: ['neck'] }

beforeEach(() => {
  resolveAuth.mockReset().mockResolvedValue(USER)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const ANON = { userId: 'anon-123', claims: {} } as unknown as VerifyResult
/** Both kinds of guest: no JWT, and DeepSpace's anonymous viewer session. */
const GUESTS: [string, VerifyResult | null][] = [
  ['no session', null],
  ['an anonymous session', ANON],
]

describe('auth', () => {
  it.each(GUESTS)('/tts serves a guest with %s', async (_, auth) => {
    resolveAuth.mockResolvedValue(auth)
    fetchMock.mockResolvedValue(audioReply())
    const res = await post('tts', { text: 'Hello' }, ALL_KEYS)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg')
  })

  it.each(GUESTS)('/plan, /intro and /summary serve a guest with %s', async (_, auth) => {
    resolveAuth.mockResolvedValue(auth)
    expect(await (await post('plan', PLAN_REQUEST)).json()).toMatchObject({ source: 'fallback', fallbackReason: 'no_api_key' })
    expect(await (await post('intro', INTRO_REQUEST)).json()).toMatchObject({ source: 'fallback', fallbackReason: 'no_api_key' })
    expect(await (await post('summary', SUMMARY_REQUEST)).json()).toMatchObject({ source: 'fallback', fallbackReason: 'no_api_key' })
  })

  it('calls Gemini for a guest', async () => {
    resolveAuth.mockResolvedValue(null)
    fetchMock.mockResolvedValue(geminiReply(JSON.stringify(GEMINI_PLAN)))
    const body = (await (await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))).json()) as PlanResponse
    expect(body.source).toBe('gemini')
  })

  it('passes the raw request to resolveAuth', async () => {
    await post('plan', PLAN_REQUEST)
    const [req] = resolveAuth.mock.calls[0]
    expect(req.headers.get('Authorization')).toBe('Bearer test-jwt')
  })
})

describe('Gemini guest limit', () => {
  it('answers a guest over the limit with the fallback, without calling Gemini', async () => {
    resolveAuth.mockResolvedValue(null)
    fetchMock.mockResolvedValueOnce(geminiReply(JSON.stringify(GEMINI_PLAN)))
    const app = makeApp({ geminiGuest: limiter(1) })
    const e = env({ GEMINI_API_KEY: GEMINI_KEY })

    expect(await (await postTo(app, 'plan', PLAN_REQUEST, e)).json()).toMatchObject({ source: 'gemini' })
    expect(await (await postTo(app, 'plan', PLAN_REQUEST, e)).json()).toMatchObject({
      source: 'fallback',
      fallbackReason: 'rate_limited',
    })
    expect(await (await postTo(app, 'intro', INTRO_REQUEST, e)).json()).toMatchObject({ fallbackReason: 'rate_limited' })
    expect(await (await postTo(app, 'summary', SUMMARY_REQUEST, e)).json()).toMatchObject({ fallbackReason: 'rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('counts each IP separately', async () => {
    resolveAuth.mockResolvedValue(null)
    const app = makeApp({ geminiGuest: limiter(1) })
    await postTo(app, 'plan', PLAN_REQUEST, env(), '198.51.100.1')
    const other = await (await postTo(app, 'plan', PLAN_REQUEST, env(), '198.51.100.2')).json()
    expect(other).toMatchObject({ fallbackReason: 'no_api_key' })
  })

  it('does not count invalid bodies', async () => {
    resolveAuth.mockResolvedValue(null)
    const app = makeApp({ geminiGuest: limiter(1) })
    expect((await postTo(app, 'plan', { discomfortAreas: ['knees'] })).status).toBe(400)
    expect(await (await postTo(app, 'plan', PLAN_REQUEST)).json()).toMatchObject({ fallbackReason: 'no_api_key' })
  })

  it('does not count signed-in users against the guest limit', async () => {
    const app = makeApp({ geminiGuest: limiter(1) })
    for (let i = 0; i < 3; i++) {
      expect(await (await postTo(app, 'plan', PLAN_REQUEST)).json()).toMatchObject({ fallbackReason: 'no_api_key' })
    }
  })
})

describe('Gemini per-account limit', () => {
  const OTHER_USER = { userId: 'user-2', claims: {} } as unknown as VerifyResult

  it('answers a user over the limit with the fallback, without calling Gemini', async () => {
    fetchMock.mockResolvedValueOnce(geminiReply(JSON.stringify(GEMINI_PLAN)))
    const app = makeApp({ geminiUser: limiter(1) })
    const e = env({ GEMINI_API_KEY: GEMINI_KEY })

    expect(await (await postTo(app, 'plan', PLAN_REQUEST, e)).json()).toMatchObject({ source: 'gemini' })
    expect(await (await postTo(app, 'intro', INTRO_REQUEST, e)).json()).toMatchObject({
      source: 'fallback',
      fallbackReason: 'rate_limited',
    })
    expect(await (await postTo(app, 'summary', SUMMARY_REQUEST, e)).json()).toMatchObject({ fallbackReason: 'rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith('[coach] intro: over the user rate limit')
  })

  it('counts each account separately', async () => {
    const app = makeApp({ geminiUser: limiter(1) })
    await postTo(app, 'plan', PLAN_REQUEST)
    resolveAuth.mockResolvedValue(OTHER_USER)
    expect(await (await postTo(app, 'plan', PLAN_REQUEST)).json()).toMatchObject({ fallbackReason: 'no_api_key' })
  })
})

describe('TTS limits', () => {
  const tts = (app: Hono<AppContext>, ip?: string) => postTo(app, 'tts', { text: 'Hello' }, ALL_KEYS, ip)

  beforeEach(() => {
    fetchMock.mockImplementation(async () => audioReply())
  })

  it('returns 429 to a user over the limit, without calling ElevenLabs', async () => {
    const app = makeApp({ ttsUser: limiter(1) })
    expect((await tts(app)).status).toBe(200)
    const res = await tts(app)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'tts_rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns 429 to a guest over the limit, counted per IP', async () => {
    resolveAuth.mockResolvedValue(null)
    const app = makeApp({ ttsGuest: limiter(1) })
    expect((await tts(app, '198.51.100.1')).status).toBe(200)
    expect((await tts(app, '198.51.100.1')).status).toBe(429)
    expect((await tts(app, '198.51.100.2')).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not count invalid bodies', async () => {
    const app = makeApp({ ttsUser: limiter(1) })
    expect((await postTo(app, 'tts', { text: '' }, ALL_KEYS)).status).toBe(400)
    expect((await tts(app)).status).toBe(200)
  })
})

describe('protection flags', () => {
  describe('GEMINI_REQUIRE_SIGN_IN', () => {
    const e = env({ ...ALL_KEYS, GEMINI_REQUIRE_SIGN_IN: '1' })

    it.each(GUESTS)('gives a guest with %s the Gemini fallback but keeps the ElevenLabs voice', async (_, auth) => {
      resolveAuth.mockResolvedValue(auth)
      fetchMock.mockResolvedValue(audioReply())
      const fallback = { source: 'fallback', fallbackReason: 'sign_in_required' }
      expect(await (await post('plan', PLAN_REQUEST, e)).json()).toMatchObject(fallback)
      expect(await (await post('intro', INTRO_REQUEST, e)).json()).toMatchObject(fallback)
      expect(await (await post('summary', SUMMARY_REQUEST, e)).json()).toMatchObject(fallback)
      expect((await post('tts', { text: 'Hello' }, e)).status).toBe(200)
      // The only provider call was ElevenLabs.
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(String(fetchMock.mock.calls[0][0])).toContain('/v1/text-to-speech/')
    })

    it('still serves a signed-in user', async () => {
      fetchMock.mockResolvedValueOnce(geminiReply(JSON.stringify(GEMINI_PLAN))).mockResolvedValueOnce(audioReply())
      expect(await (await post('plan', PLAN_REQUEST, e)).json()).toMatchObject({ source: 'gemini' })
      expect((await post('tts', { text: 'Hello' }, e)).status).toBe(200)
    })

    it('is off when set to 0', async () => {
      resolveAuth.mockResolvedValue(null)
      fetchMock.mockResolvedValue(geminiReply(JSON.stringify(GEMINI_PLAN)))
      const off = env({ ...ALL_KEYS, GEMINI_REQUIRE_SIGN_IN: '0' })
      expect(await (await post('plan', PLAN_REQUEST, off)).json()).toMatchObject({ source: 'gemini' })
    })

    it("doesn't count a refused guest against the guest limit", async () => {
      resolveAuth.mockResolvedValue(null)
      fetchMock.mockResolvedValue(geminiReply(JSON.stringify(GEMINI_PLAN)))
      const app = makeApp({ geminiGuest: limiter(1) })
      await postTo(app, 'plan', PLAN_REQUEST, e)
      await postTo(app, 'plan', PLAN_REQUEST, e)
      expect(await (await postTo(app, 'plan', PLAN_REQUEST, ALL_KEYS)).json()).toMatchObject({ source: 'gemini' })
    })
  })

  describe('AI_DISABLED', () => {
    const e = env({ ...ALL_KEYS, AI_DISABLED: 'true', GEMINI_REQUIRE_SIGN_IN: '1' })
    const EVERYONE: [string, VerifyResult | null][] = [...GUESTS, ['a signed-in user', USER]]

    it.each(EVERYONE)('gives %s the fallback and the browser voice, without calling anything', async (_, auth) => {
      resolveAuth.mockResolvedValue(auth)
      const fallback = { source: 'fallback', fallbackReason: 'disabled' }
      const plan = (await (await post('plan', PLAN_REQUEST, e)).json()) as PlanResponse
      expect(plan).toMatchObject(fallback)
      expect(plan.plan.stretches.length).toBeGreaterThanOrEqual(3)
      expect(await (await post('intro', INTRO_REQUEST, e)).json()).toMatchObject(fallback)
      expect(await (await post('summary', SUMMARY_REQUEST, e)).json()).toMatchObject(fallback)
      const tts = await post('tts', { text: 'Hello' }, e)
      expect(tts.status).toBe(503)
      expect(await tts.json()).toEqual({ error: 'tts_unavailable' })
      expect(fetchMock).not.toHaveBeenCalled()
      expect(resolveAuth).not.toHaveBeenCalled()
    })
  })
})

describe('POST /api/coach/plan', () => {
  it('uses the fallback plan without calling Gemini when there is no key', async () => {
    const res = await post('plan', PLAN_REQUEST)
    expect(res.status).toBe(200)
    const body = (await res.json()) as PlanResponse
    expect(body.source).toBe('fallback')
    expect(body.fallbackReason).toBe('no_api_key')
    expect(body.plan.stretches.length).toBeGreaterThanOrEqual(4)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns the Gemini plan with sides and reps filled from the library', async () => {
    fetchMock.mockResolvedValue(geminiReply(JSON.stringify(GEMINI_PLAN)))
    const res = await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))
    const body = (await res.json()) as PlanResponse
    expect(body.source).toBe('gemini')
    expect(body.fallbackReason).toBeUndefined()
    expect(body.plan.summary).toBe(GEMINI_PLAN.summary)
    expect(body.plan.stretches[0]).toEqual({ ...GEMINI_PLAN.stretches[0], sides: 'both' })
    expect(body.plan.stretches.find((s) => s.id === 'shoulder_shrug')).toMatchObject({ sides: 'none', reps: 10 })
  })

  it('sends the key in a header, the model in the URL, and the stretch IDs as an enum', async () => {
    fetchMock.mockResolvedValue(geminiReply(JSON.stringify(GEMINI_PLAN)))
    await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain(`/models/${GEMINI_MODEL}:generateContent`)
    expect(String(url)).not.toContain(GEMINI_KEY)
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(GEMINI_KEY)

    const sent = JSON.parse(String(init?.body))
    expect(sent.generationConfig.responseMimeType).toBe('application/json')
    expect(sent.generationConfig.responseJsonSchema.properties.stretches.items.properties.id.enum).toEqual([
      ...PLAN_STRETCH_IDS,
    ])
    expect(sent.contents[0].parts[0].text).toContain('Slouched 42% of the time')
  })

  it.each([
    ['garbage text', 'not json at all {'],
    ['the wrong shape', JSON.stringify({ hello: 'world' })],
    ['too few stretches', JSON.stringify({ ...GEMINI_PLAN, stretches: GEMINI_PLAN.stretches.slice(0, 2) })],
    [
      'duplicate stretches',
      JSON.stringify({ ...GEMINI_PLAN, stretches: [...GEMINI_PLAN.stretches.slice(0, 3), GEMINI_PLAN.stretches[0]] }),
    ],
    [
      'a disabled stretch',
      JSON.stringify({ ...GEMINI_PLAN, stretches: [...GEMINI_PLAN.stretches.slice(0, 3), { id: 'cross_body', reason: 'x', holdSeconds: 20 }] }),
    ],
    [
      'an invented stretch',
      JSON.stringify({ ...GEMINI_PLAN, stretches: [...GEMINI_PLAN.stretches.slice(0, 3), { id: 'wrist_roll', reason: 'x', holdSeconds: 20 }] }),
    ],
  ])('falls back on %s from Gemini', async (_, text) => {
    fetchMock.mockResolvedValue(geminiReply(text))
    const res = await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))
    expect(res.status).toBe(200)
    const body = (await res.json()) as PlanResponse
    expect(body).toMatchObject({ source: 'fallback', fallbackReason: 'invalid_output' })
    expect(body.plan.stretches[0].id).toBe('shoulder_shrug') // fallback for neck + shoulders
  })

  it('falls back when Gemini errors or the network fails', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"error":{"message":"boom"}}', { status: 500 }))
    let body = (await (await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))).json()) as PlanResponse
    expect(body).toMatchObject({ source: 'fallback', fallbackReason: 'gemini_failed' })

    fetchMock.mockRejectedValueOnce(new TypeError('network down'))
    body = (await (await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))).json()) as PlanResponse
    expect(body).toMatchObject({ source: 'fallback', fallbackReason: 'gemini_failed' })
  })

  it('falls back when Gemini returns no text (e.g. blocked)', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { status: 200 }))
    const body = (await (await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))).json()) as PlanResponse
    expect(body).toMatchObject({ source: 'fallback', fallbackReason: 'gemini_failed' })
  })

  it('never logs the API key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fetchMock.mockResolvedValue(new Response('denied', { status: 403 }))
    await post('plan', PLAN_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain(GEMINI_KEY)
  })

  it('rejects an invalid body with 400 and an oversized one with 413', async () => {
    let res = await post('plan', { discomfortAreas: ['knees'] })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'invalid_body', issues: [{ path: 'discomfortAreas.0' }] })

    res = await post('plan', '{not json')
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_json' })

    res = await post('plan', { discomfortAreas: [], padding: 'x'.repeat(9000) })
    expect(res.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/coach/intro and /summary', () => {
  it('returns template text without a key', async () => {
    const intro = (await (await post('intro', INTRO_REQUEST)).json()) as TextResponse
    expect(intro).toMatchObject({ source: 'fallback', fallbackReason: 'no_api_key' })
    expect(intro.text).toContain('neck side tilt')

    const summary = (await (await post('summary', SUMMARY_REQUEST)).json()) as TextResponse
    expect(summary).toMatchObject({ source: 'fallback', fallbackReason: 'no_api_key' })
    expect(summary.text).toContain('2 of 3 stretches')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("returns Gemini's text when it validates", async () => {
    fetchMock.mockResolvedValue(geminiReply(JSON.stringify({ text: ' Let’s start with a gentle neck tilt. ' })))
    const res = await post('intro', INTRO_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))
    expect(await res.json()).toEqual({ text: 'Let’s start with a gentle neck tilt.', source: 'gemini' })
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(sent.generationConfig.responseJsonSchema.required).toEqual(['text'])
  })

  it('falls back when the text is too long to speak in one TTS call', async () => {
    fetchMock.mockResolvedValue(geminiReply(JSON.stringify({ text: 'blah '.repeat(200) })))
    const res = await post('summary', SUMMARY_REQUEST, env({ GEMINI_API_KEY: GEMINI_KEY }))
    expect(await res.json()).toMatchObject({ source: 'fallback', fallbackReason: 'invalid_output' })
  })

  it('validates the body', async () => {
    expect((await post('intro', { stretches: ['yoga'], discomfortAreas: [] })).status).toBe(400)
    expect((await post('summary', { stretches: [], durationSeconds: 10 })).status).toBe(400)
  })
})

describe('POST /api/coach/tts', () => {
  const ttsEnv = env({ ELEVENLABS_API_KEY: ELEVEN_KEY, ELEVENLABS_VOICE_ID: VOICE_ID })

  it('returns 503 when ElevenLabs is not configured, so the client uses the browser voice', async () => {
    let res = await post('tts', { text: 'Hello' })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'tts_unavailable' })

    res = await post('tts', { text: 'Hello' }, env({ ELEVENLABS_API_KEY: ELEVEN_KEY }))
    expect(res.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('streams back audio/mpeg from ElevenLabs', async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'audio/mpeg' } }))
    const res = await post('tts', { text: '  Nice work today.  ' }, ttsEnv)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg')
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3])

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain(`/v1/text-to-speech/${VOICE_ID}`)
    expect(new Headers(init?.headers).get('xi-api-key')).toBe(ELEVEN_KEY)
    expect(JSON.parse(String(init?.body))).toEqual({
      text: 'Nice work today.',
      model_id: ELEVENLABS_MODEL_ID,
      voice_settings: VOICE_SETTINGS,
    })
  })

  it('rejects text over the cap', async () => {
    const res = await post('tts', { text: 'x'.repeat(601) }, ttsEnv)
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns 502 when ElevenLabs fails', async () => {
    fetchMock.mockResolvedValue(new Response('{"detail":"invalid api key"}', { status: 401 }))
    const res = await post('tts', { text: 'Hello' }, ttsEnv)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'tts_failed' })
  })

  it('passes an ElevenLabs rate limit through as 429', async () => {
    fetchMock.mockResolvedValue(new Response('{"detail":"too many requests"}', { status: 429 }))
    const res = await post('tts', { text: 'Hello' }, ttsEnv)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'tts_rate_limited' })
  })

  it('returns 502 when the network fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'))
    const res = await post('tts', { text: 'Hello' }, ttsEnv)
    expect(res.status).toBe(502)
  })
})
