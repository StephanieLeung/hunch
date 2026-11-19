/**
 * Server-side switches that protect our Gemini and ElevenLabs quotas. They're
 * read from `env` (the DeepSpace secrets store), not src/config.ts, because
 * client flags can be bypassed. '1' or 'true' = on; anything else = off.
 *
 *   GEMINI_REQUIRE_SIGN_IN  guests get the built-in plan, intro and summary
 *                           instead of Gemini, but keep the ElevenLabs voice
 *                           (it can't bill overage on our plan; Gemini might)
 *   AI_DISABLED             nobody gets Gemini or ElevenLabs
 *
 * Flip with `npx deepspace secrets set AI_DISABLED=1`, then `npx deepspace deploy`.
 */

export interface AiFlags {
  geminiRequiresSignIn: boolean
  disabled: boolean
}

export function envFlag(value: string | undefined): boolean {
  const v = value?.trim().toLowerCase()
  return v === '1' || v === 'true'
}

export function readAiFlags(env: { GEMINI_REQUIRE_SIGN_IN?: string; AI_DISABLED?: string }): AiFlags {
  return { geminiRequiresSignIn: envFlag(env.GEMINI_REQUIRE_SIGN_IN), disabled: envFlag(env.AI_DISABLED) }
}
