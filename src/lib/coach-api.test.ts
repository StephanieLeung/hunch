import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getAuthToken } = vi.hoisted(() => ({ getAuthToken: vi.fn<() => Promise<string | null>>() }))
vi.mock('deepspace', () => ({ getAuthToken }))

import { coachApi, CoachApiError } from './coach-api'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  getAuthToken.mockReset().mockResolvedValue('jwt-abc')
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('coachApi', () => {
  it('sends the JWT as a Bearer token with a JSON body', async () => {
    fetchMock.mockResolvedValue(json({ text: 'hi', source: 'gemini' }))
    const res = await coachApi.intro({ stretches: ['neck_tilt'], discomfortAreas: [] })
    expect(res).toEqual({ text: 'hi', source: 'gemini' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/coach/intro')
    expect(init?.method).toBe('POST')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer jwt-abc')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(JSON.parse(String(init?.body))).toEqual({ stretches: ['neck_tilt'], discomfortAreas: [] })
  })

  it('calls without an Authorization header when signed out (guests)', async () => {
    getAuthToken.mockResolvedValue(null)
    fetchMock.mockResolvedValue(json({ plan: { stretches: [], summary: '' }, source: 'gemini' }))
    await coachApi.plan({ discomfortAreas: [] })
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers)
    expect(headers.has('Authorization')).toBe(false)
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('throws CoachApiError with the server error code', async () => {
    fetchMock.mockResolvedValue(json({ error: 'invalid_body' }, 400))
    const err = await coachApi.summary({ stretches: [], durationSeconds: 0 }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(CoachApiError)
    expect(err).toMatchObject({ status: 400, code: 'invalid_body' })
  })

  it('tts returns a Blob, or null when TTS is not configured', async () => {
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'audio/mpeg' } }))
    const blob = await coachApi.tts('Hello')
    expect(blob?.size).toBe(2)

    fetchMock.mockResolvedValueOnce(json({ error: 'tts_unavailable' }, 503))
    expect(await coachApi.tts('Hello')).toBeNull()

    fetchMock.mockResolvedValueOnce(json({ error: 'tts_failed' }, 502))
    await expect(coachApi.tts('Hello')).rejects.toMatchObject({ status: 502, code: 'tts_failed' })
  })
})
