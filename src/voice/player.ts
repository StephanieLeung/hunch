/**
 * The voice coach's player: one queue, never two lines at once.
 *
 * - Static lines (stretch announcements, nudges, corrections, countdowns; ids in
 *   voice-lines.json) play the pre-generated ElevenLabs clips in
 *   public/audio/<id>.mp3. They're committed and free to play, so this happens
 *   in every VOICE_MODE. If a clip is missing or won't play, the browser voice
 *   speaks the same text.
 * - Dynamic text (the Gemini intro and summary) uses ElevenLabs TTS only in
 *   VOICE_MODE=elevenlabs, because each call costs characters. Otherwise, or if
 *   TTS is off, rate-limited, not configured or fails, the free browser voice speaks it.
 *
 * No DeepSpace imports (CLAUDE.md): the TTS call is passed in as `fetchTts`
 * (the app passes coachApi.tts).
 *
 *   const voice = createVoicePlayer({ mode: VOICE_MODE, fetchTts: coachApi.tts })
 *   voice.play('nudge.slouch')
 *   voice.play(e.correctionId, { ifIdle: true })   // drop it if something's already playing
 *   voice.play('countdown.3', { interrupt: true })  // cut off whatever's playing: timing matters
 *   await voice.say(intro.text)
 *   voice.stop()
 */

import type { VoiceMode } from '../config'
import voiceLines from './voice-lines.json'

/** id → spoken text, for every static line. */
export const VOICE_LINES: Readonly<Record<string, string>> = voiceLines

/** A line that takes longer than this is cut off, so a stalled clip can't block the nudges behind it (long say() text gets more). */
export const MAX_LINE_MS = 20_000

/** say() gets at least this much time per character (slower than any voice, plus the TTS fetch). */
const SAY_MS_PER_CHAR = 100

/** Where sound actually comes from. Swapped for a fake in tests. */
export interface VoiceBackend {
  /** Plays a clip. Resolves when it ends or is cancelled; rejects if it can't load or play. */
  playUrl(url: string): Promise<void>
  /** Speaks with the browser voice. Resolves when done, cancelled, or unsupported. */
  speak(text: string): Promise<void>
  /** Stops whatever is playing now; its pending promise resolves. */
  cancel(): void
}

export interface VoicePlayerOptions {
  mode: VoiceMode
  /** ElevenLabs audio for dynamic text; null when TTS is off or not configured. Only used in `elevenlabs` mode. */
  fetchTts?: (text: string) => Promise<Blob | null>
  backend?: VoiceBackend
  /** URL folder of the static clips. */
  audioBase?: string
  maxLineMs?: number
}

export interface PlayOptions {
  /** Drop this line (resolve at once) when something is already playing or queued. For corrections. */
  ifIdle?: boolean
  /**
   * Cut off the current line and drop the queue, then play this one now. For lines tied to a
   * moment, like the hold countdown, which would be wrong if they waited their turn.
   */
  interrupt?: boolean
}

export interface VoicePlayer {
  /** Queues a static line by id. Resolves when it has finished (or was dropped or stopped). */
  play(id: string, options?: PlayOptions): Promise<void>
  /** Queues dynamic text (intro, summary). */
  say(text: string, options?: PlayOptions): Promise<void>
  /** Stops the current line and drops everything queued. */
  stop(): void
  /** Something is playing or queued. */
  readonly busy: boolean
}

interface Job {
  run(isStale: () => boolean): Promise<void>
  /** Cut the line off after this long. */
  maxMs: number
  done(): void
}

export function createVoicePlayer({
  mode,
  fetchTts,
  backend = browserBackend(),
  audioBase = '/audio',
  maxLineMs = MAX_LINE_MS,
}: VoicePlayerOptions): VoicePlayer {
  const queue: Job[] = []
  let current: Job | null = null
  /** Bumped by stop(), so a line that was cut off doesn't fall back to speaking. */
  let generation = 0

  async function playStatic(id: string, isStale: () => boolean) {
    const text = VOICE_LINES[id]
    if (text === undefined) {
      console.warn(`[voice] no line "${id}" in voice-lines.json`)
      return
    }
    try {
      await backend.playUrl(`${audioBase}/${encodeURIComponent(id)}.mp3`)
    } catch {
      if (!isStale()) await backend.speak(text)
    }
  }

  async function playDynamic(text: string, isStale: () => boolean) {
    if (mode === 'elevenlabs' && fetchTts) {
      let blob: Blob | null = null
      try {
        blob = await fetchTts(text)
      } catch (err) {
        console.warn('[voice] TTS failed, using the browser voice', err)
      }
      if (isStale()) return
      if (blob) {
        const url = URL.createObjectURL(blob)
        try {
          await backend.playUrl(url)
          return
        } catch {
          // fall through to the browser voice
        } finally {
          URL.revokeObjectURL(url)
        }
        if (isStale()) return
      }
    }
    await backend.speak(text)
  }

  /**
   * Ends the line after its cap even if the backend never reports back. A line that was cut off
   * counts as stale, so a TTS fetch that answers later doesn't start talking over the next line.
   */
  function capped(job: Job, isStale: () => boolean): Promise<void> {
    let cutOff = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const line = job.run(() => cutOff || isStale())
    const cap = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        cutOff = true
        backend.cancel()
        resolve()
      }, job.maxMs)
    })
    return Promise.race([line, cap]).finally(() => clearTimeout(timer))
  }

  async function pump() {
    if (current) return
    while (queue.length) {
      const job = queue.shift()!
      current = job
      const gen = generation
      try {
        await capped(job, () => gen !== generation)
      } catch (err) {
        console.warn('[voice] line failed', err)
      }
      current = null
      job.done()
    }
  }

  function stop() {
    generation++
    for (const job of queue.splice(0)) job.done()
    backend.cancel()
  }

  function enqueue(run: Job['run'], maxMs: number, options?: PlayOptions): Promise<void> {
    if (options?.ifIdle && (current || queue.length)) return Promise.resolve()
    if (options?.interrupt) stop()
    return new Promise<void>((resolve) => {
      queue.push({ run, maxMs, done: resolve })
      void pump()
    })
  }

  return {
    play: (id, options) => enqueue((isStale) => playStatic(id, isStale), maxLineMs, options),
    // Dynamic text can run long (a 50-word recap is ~20 s spoken, after the TTS fetch).
    say: (text, options) =>
      enqueue((isStale) => playDynamic(text, isStale), Math.max(maxLineMs, text.length * SAY_MS_PER_CHAR), options),
    stop,
    get busy() {
      return current !== null || queue.length > 0
    },
  }
}

/** Real sound: an <audio> element for clips, speechSynthesis for the browser voice. */
export function browserBackend(): VoiceBackend {
  /** Ends the item that's playing now (resolves its promise). */
  let settleCurrent: (() => void) | null = null

  return {
    playUrl(url) {
      return new Promise<void>((resolve, reject) => {
        const audio = new Audio(url)
        let settled = false
        const finish = (err?: unknown) => {
          if (settled) return
          settled = true
          audio.onended = null
          audio.onerror = null
          if (settleCurrent === stop) settleCurrent = null
          if (err === undefined) resolve()
          else reject(err instanceof Error ? err : new Error(String(err)))
        }
        const stop = () => {
          audio.pause()
          finish()
        }
        settleCurrent = stop
        audio.onended = () => finish()
        audio.onerror = () => finish(new Error(`Couldn't play ${url}`))
        audio.play().catch((err: unknown) => finish(err ?? new Error(`Couldn't play ${url}`)))
      })
    },

    speak(text) {
      const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis
      if (!synth) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text)
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          if (settleCurrent === stop) settleCurrent = null
          resolve()
        }
        const stop = () => {
          synth.cancel()
          finish()
        }
        settleCurrent = stop
        utterance.onend = finish
        utterance.onerror = finish
        synth.speak(utterance)
      })
    },

    cancel() {
      const settle = settleCurrent
      settleCurrent = null
      settle?.()
    },
  }
}
