# Sponsor notes: Hunch

Raw material for the sponsor writeups. Add to it as things happen: what each tool did, numbers, surprises, screenshots (drop images in `docs/img/`). Writing this at hour 23 from memory is painful.

## Gemini API

- **What it does:** three kinds of call, all server-side from the worker with our own key: the **stretch plan**, the spoken **session intro** and the spoken **session summary** (`src/server/coach-routes.ts`). The plan is written twice per scan: a starter plan from the discomfort areas at onboarding, then a personalized one from how the user actually sat during their first ~10 minutes of work mode.
- **Model:** `gemini-3.8-flash` via `generateContent`, `thinkingLevel: low` (`src/server/gemini.ts`).
- **Structured output keeps it honest:** `responseMimeType: application/json` + `responseJsonSchema`. The stretch IDs are an `enum` of only the stretches the camera can coach right now (8 of our 9; one was switched off when its detection proved unreliable), and the plan is 3–4 items, so Gemini still chooses but can't pick a stretch we can't coach. The server still re-validates every response with zod.
- **Numbers in, never video:** the prompt gets only the drift summary (how far the user's posture moved from their own upright baseline) and the discomfort areas they ticked. No frames or images ever leave the browser.
- **Never dead-ends a demo:** if the key is missing, the call fails or the output is invalid, the route returns a built-in plan/intro/summary and says why (`source: 'fallback'`, `fallbackReason`).
- **Prompt guardrails:** no diagnoses or medical claims. A stretch's reason may only name an area that stretch actually helps. If no enabled stretch covers an area the user reports, the prompt says so and Gemini suggests a desk-setup tip instead.

## ElevenLabs

- **What it does:** the voice coach for all guidance, corrections and nudges.
- **Model:** `eleven_flash_v2_5`, MP3 44.1 kHz (`src/server/elevenlabs.ts`).
- **Static lines are pre-generated** (`npm run voice:generate`) into `public/audio/` and committed: stretch announcements, nudges, corrections, countdowns, session cues. A manifest stores a hash of (text, voice, model, voice settings) per line, so re-running only pays for lines that changed.
- **Dynamic lines** (the Gemini-written intro and summary) go through `/api/coach/tts`, for guests too: capped at 600 characters and rate-limited per IP and per account. The app falls back to the browser's free voice if TTS is off, over the limit or not configured.
- **Guided session:** the coach announces each stretch (name, instruction, which side first). That, the form corrections ("Keep your shoulders down and level…", triggered by the camera's form checks), "Hold it there" and a 3-2-1 countdown are all pre-generated clips. The Gemini intro and recap are spoken through ElevenLabs TTS.
- **Work mode:** the slouch nudges ("Quick posture check…") and the stretch-break reminder are ElevenLabs clips. They play from a floating Picture-in-Picture widget while you work in other apps. One queue means two lines never talk over each other.

## DeepSpace

- **Hosting + worker:** a Hono app on Cloudflare Workers via DeepSpace; our `/api/coach/*` routes sit next to the platform routes in `worker.ts`.
- **Auth:** sign-in is optional. Every `/api/coach/*` route reads the DeepSpace JWT (`resolveAuth`) to tell guests from users, then rate-limits per IP or per account: over the limit, the Gemini routes answer with built-in text and TTS falls back to the browser voice, so nobody can burn our API keys from a found URL. Two server-side flags in the secrets store lock it down further: `GEMINI_REQUIRE_SIGN_IN` (Gemini for signed-in users only) and `AI_DISABLED` (no Gemini or ElevenLabs).
- **Secrets:** Gemini and ElevenLabs keys live in the DeepSpace secrets store and only ever reach worker code.
- **Data:** three collections (`profile`, `plan`, `sessions`), each readable and writable only by its owner. The DeepSpace server enforces it (`'own'` permissions on a server-stamped `userId`), so it doesn't rely on client filtering. Only numbers are stored: a posture baseline, drift percentages and plan choices, never video.
- **To log:** first deploy to `hunch.app.space`.

## Log

- _Add dated entries here: what worked, what surprised us, numbers worth quoting._
