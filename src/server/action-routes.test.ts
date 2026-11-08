import { Hono } from 'hono'
import type { VerifyResult } from 'deepspace/worker'
import { describe, expect, it, vi } from 'vitest'
import type { AppContext, Env } from '../../worker'
import { registerActionRoutes } from './action-routes'

const USER = { userId: 'user-1', claims: {} } as unknown as VerifyResult

function call(name: string) {
  const app = new Hono<AppContext>()
  registerActionRoutes(app, async () => USER)
  const env = { GEMINI_API_KEY: 'secret-gemini', APP_OWNER_JWT: 'secret-owner', RECORD_ROOMS: { get: vi.fn(), idFromName: vi.fn() } }
  return app.request(
    `/api/actions/${name}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-jwt' }, body: '{}' },
    env as unknown as Env,
  )
}

describe('POST /api/actions/:name', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'missing'])(
    'refuses %s, which is not a registered action, without leaking env',
    async (name) => {
      vi.spyOn(console, 'info').mockImplementation(() => {})
      const res = await call(name)
      expect(res.status).toBe(404)
      expect(await res.text()).not.toContain('secret')
    },
  )
})
