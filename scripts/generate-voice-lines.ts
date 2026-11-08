/**
 * Generates the static voice lines in src/voice/voice-lines.json into
 * public/audio/<id>.mp3 via ElevenLabs. Commit the audio and the manifest.
 *
 * Only lines that are new or changed are generated: public/audio/manifest.json
 * records a hash of (text, voice, model, voice settings) per ID, so re-running costs nothing
 * unless a line's text, the voice, the model or VOICE_SETTINGS changed.
 *
 *   npm run voice:generate              generate new/changed lines
 *   npm run voice:generate -- --dry-run show what would be generated and the character cost
 *   npm run voice:generate -- --force   regenerate everything
 *
 * Reads ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID from the environment
 * (the npm script loads .dev.vars and .env.local). Never prints the key.
 * Runs with Node's built-in TypeScript support: no extra dependencies.
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { ELEVENLABS_MODEL_ID, synthesizeSpeech, VOICE_SETTINGS } from '../src/server/elevenlabs.ts'

const LINES_PATH = 'src/voice/voice-lines.json'
const AUDIO_DIR = 'public/audio'
const MANIFEST_PATH = `${AUDIO_DIR}/manifest.json`
/** IDs become file names: `<stretchId>.<problem>` style, lowercase snake_case segments. */
const ID_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/

type Manifest = Record<string, string>

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const force = args.has('--force')

function lineHash(text: string, voiceId: string): string {
  return createHash('sha256')
    .update(`${ELEVENLABS_MODEL_ID}\n${voiceId}\n${JSON.stringify(VOICE_SETTINGS)}\n${text}`)
    .digest('hex')
    .slice(0, 16)
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  if (!existsSync(path)) return fallback
  return JSON.parse(await readFile(path, 'utf8')) as T
}

async function main(): Promise<void> {
  const lines = await readJson<Record<string, string>>(LINES_PATH, {})
  const manifest = await readJson<Manifest>(MANIFEST_PATH, {})

  const bad = Object.keys(lines).filter((id) => !ID_PATTERN.test(id))
  if (bad.length) throw new Error(`Invalid voice line IDs (use lowercase snake_case segments): ${bad.join(', ')}`)

  const apiKey = process.env.ELEVENLABS_API_KEY
  const voiceId = process.env.ELEVENLABS_VOICE_ID
  if (!voiceId) throw new Error('ELEVENLABS_VOICE_ID is not set (npx deepspace secrets set, then dev start to refresh .dev.vars)')
  if (!apiKey && !dryRun) throw new Error('ELEVENLABS_API_KEY is not set')

  const todo = Object.entries(lines).filter(([id, text]) => {
    const fresh = existsSync(`${AUDIO_DIR}/${id}.mp3`) && manifest[id] === lineHash(text, voiceId)
    return force || !fresh
  })
  const chars = todo.reduce((n, [, text]) => n + text.length, 0)
  const orphans = Object.keys(manifest).filter((id) => !(id in lines))

  console.log(`${Object.keys(lines).length} lines, ${todo.length} to generate (${chars} characters), model ${ELEVENLABS_MODEL_ID}`)
  if (orphans.length) console.log(`Not in voice-lines.json any more (delete their mp3s if unused): ${orphans.join(', ')}`)
  if (dryRun) {
    for (const [id, text] of todo) console.log(`  ${id}: ${text}`)
    return
  }
  if (!apiKey) return

  await mkdir(AUDIO_DIR, { recursive: true })
  let failed = 0
  for (const [id, text] of todo) {
    try {
      const audio = await synthesizeSpeech({ apiKey, voiceId, text })
      await writeFile(`${AUDIO_DIR}/${id}.mp3`, new Uint8Array(audio))
      manifest[id] = lineHash(text, voiceId)
      // Save after every line so an interrupted run keeps its progress.
      await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)
      console.log(`  ✓ ${id}`)
    } catch (err) {
      failed++
      console.error(`  ✗ ${id}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  if (failed) {
    console.error(`${failed} line(s) failed`)
    process.exitCode = 1
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
