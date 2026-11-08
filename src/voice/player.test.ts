import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVoicePlayer, VOICE_LINES, type VoiceBackend } from './player'

/** Lets queued promise chains run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A backend that records calls and only finishes a line when told to. */
function fakeBackend({ failUrls = [] as string[] } = {}) {
  const log: string[] = []
  const pending: (() => void)[] = []
  let active = 0
  let maxActive = 0

  const hold = () =>
    new Promise<void>((resolve) => {
      active++
      maxActive = Math.max(maxActive, active)
      pending.push(() => {
        active--
        resolve()
      })
    })

  const backend: VoiceBackend = {
    playUrl(url) {
      log.push(`play ${url}`)
      if (failUrls.some((f) => url.endsWith(f))) return Promise.reject(new Error('404'))
      return hold()
    },
    speak(text) {
      log.push(`speak ${text}`)
      return hold()
    },
    cancel() {
      log.push('cancel')
      for (const finish of pending.splice(0)) finish()
    },
  }

  return {
    backend,
    log,
    /** Ends the line that's playing now. */
    finish: async () => {
      pending.shift()?.()
      await flush()
    },
    get maxActive() {
      return maxActive
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('static lines', () => {
  it('plays the committed clip, one line at a time, in order', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    const first = voice.play('nudge.slouch')
    void voice.play('break.reminder')
    await flush()
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3'])
    expect(voice.busy).toBe(true)

    await fake.finish()
    await first
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3', 'play /audio/break.reminder.mp3'])
    await fake.finish()
    expect(fake.maxActive).toBe(1)
    expect(voice.busy).toBe(false)
  })

  it('speaks the line with the browser voice when the clip fails', async () => {
    const fake = fakeBackend({ failUrls: ['nudge.slouch.mp3'] })
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    void voice.play('nudge.slouch')
    await flush()
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3', `speak ${VOICE_LINES['nudge.slouch']}`])
  })

  it('drops an ifIdle line when something is already playing', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    void voice.play('nudge.slouch')
    await voice.play('neck_tilt.tilt_more', { ifIdle: true }) // resolves at once
    await fake.finish()
    await flush()
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3'])
  })

  it('cuts off the current line and the queue for an interrupt line, without speaking the cut one', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    void voice.play('session.hold')
    void voice.play('session.good_form') // queued, then dropped
    await flush()
    void voice.play('countdown.3', { interrupt: true })
    await flush()
    void voice.play('countdown.2', { interrupt: true }) // "Three" still playing: cut, not skipped
    await flush()
    expect(fake.log).toEqual([
      'play /audio/session.hold.mp3',
      'cancel',
      'play /audio/countdown.3.mp3',
      'cancel',
      'play /audio/countdown.2.mp3',
    ])
    expect(fake.maxActive).toBe(1)
  })

  it('skips unknown ids', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    await voice.play('no.such_line')
    expect(fake.log).toEqual([])
    expect(warn).toHaveBeenCalled()
  })
})

describe('stop', () => {
  it('cuts off the current line, drops the queue and resolves every promise', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    const a = voice.play('nudge.slouch')
    const b = voice.play('break.reminder')
    await flush()
    voice.stop()
    await Promise.all([a, b])
    await flush()
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3', 'cancel'])
    expect(voice.busy).toBe(false)
  })

  it('plays lines queued after a stop', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend })
    void voice.play('nudge.slouch')
    await flush()
    voice.stop()
    void voice.play('break.reminder')
    await flush()
    expect(fake.log).toEqual(['play /audio/nudge.slouch.mp3', 'cancel', 'play /audio/break.reminder.mp3'])
  })
})

describe('dynamic text', () => {
  it('uses the free browser voice in browser mode, never TTS', async () => {
    const fake = fakeBackend()
    const fetchTts = vi.fn(async () => new Blob(['mp3']))
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend, fetchTts })
    void voice.say('Welcome back!')
    await flush()
    expect(fake.log).toEqual(['speak Welcome back!'])
    expect(fetchTts).not.toHaveBeenCalled()
  })

  it('plays ElevenLabs audio in elevenlabs mode', async () => {
    const fake = fakeBackend()
    const fetchTts = vi.fn(async () => new Blob(['mp3'], { type: 'audio/mpeg' }))
    const voice = createVoicePlayer({ mode: 'elevenlabs', backend: fake.backend, fetchTts })
    void voice.say('Welcome back!')
    await flush()
    expect(fetchTts).toHaveBeenCalledWith('Welcome back!')
    expect(fake.log).toHaveLength(1)
    expect(fake.log[0]).toMatch(/^play blob:/)
  })

  it('falls back to the browser voice when TTS is off (null) or fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const fetchTts of [async () => null, async () => Promise.reject(new Error('boom'))]) {
      const fake = fakeBackend()
      const voice = createVoicePlayer({ mode: 'elevenlabs', backend: fake.backend, fetchTts })
      void voice.say('Nice work today.')
      await flush()
      expect(fake.log).toEqual(['speak Nice work today.'])
    }
  })
})

describe('safety cap', () => {
  it('moves on when a line never finishes', async () => {
    const fake = fakeBackend()
    const voice = createVoicePlayer({ mode: 'browser', backend: fake.backend, maxLineMs: 20 })
    void voice.play('nudge.slouch')
    void voice.play('break.reminder')
    await new Promise((resolve) => setTimeout(resolve, 60))
    // The second line never finishes either, so it gets cut off too.
    expect(fake.log.slice(0, 3)).toEqual(['play /audio/nudge.slouch.mp3', 'cancel', 'play /audio/break.reminder.mp3'])
  })

  it("drops a cut-off line whose TTS answers later, so it never talks over the next one", async () => {
    const fake = fakeBackend()
    let deliver: (blob: Blob | null) => void = () => {}
    const fetchTts = () =>
      new Promise<Blob | null>((resolve) => {
        deliver = resolve
      })
    const voice = createVoicePlayer({ mode: 'elevenlabs', backend: fake.backend, fetchTts, maxLineMs: 20 })
    void voice.say('x') // cap: max(20 ms, 1 char × 100 ms)
    void voice.play('nudge.slouch')
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(fake.log.slice(0, 2)).toEqual(['cancel', 'play /audio/nudge.slouch.mp3'])
    deliver(null) // the TTS fetch fails late: the old line must not fall back to speaking now
    await flush()
    expect(fake.log).not.toContain('speak x')
  })
})
