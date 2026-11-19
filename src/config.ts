/**
 * App flags. Defaults below, overridable per page load with URL query params,
 * so they can flip in the deployed app without a rebuild:
 *   ?demo=1            DEMO_MODE      shrink every timer to seconds
 *   ?debug=1           DEBUG_OVERLAY  skeleton + live metric readouts
 *   ?voice=browser     VOICE_MODE     speak the dynamic intro/summary with free speechSynthesis instead
 *                                    of ElevenLabs TTS (the default, for guests too; when the server
 *                                    refuses TTS, the browser voice speaks it). Static lines are always
 *                                    the committed ElevenLabs clips
 *   ?pipcam=1          PIP_CAMERA     force the work-mode widget's camera on for this load (users can
 *                                    also toggle it; camera-preference.ts remembers their choice)
 *
 * Read once at module load; the SPA keeps them for the rest of the session.
 *
 * DEMO_MODE can also be switched on in Settings (remembered per browser in
 * localStorage). The URL wins over the stored choice: ?demo=0 forces it off.
 * Every timer reads it at load, so changing it reloads the page.
 */

export type VoiceMode = 'browser' | 'elevenlabs'

const params =
  typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)

function boolFlag(name: string, fallback: boolean): boolean {
  const v = params.get(name)
  if (v === null) return fallback
  return v === '' || v === '1' || v === 'true'
}

export const DEMO_STORAGE_KEY = 'hunch:demo'

/** Where DEMO_MODE came from: the URL (?demo), the Settings toggle, or the default (off). */
export type DemoModeSource = 'url' | 'stored' | 'default'

/** The URL's ?demo beats the stored Settings choice; neither = off. */
export function resolveDemoMode(param: string | null, stored: string | null): { on: boolean; source: DemoModeSource } {
  if (param !== null) return { on: param === '' || param === '1' || param === 'true', source: 'url' }
  if (stored === '1') return { on: true, source: 'stored' }
  return { on: false, source: 'default' }
}

function readStoredDemo(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(DEMO_STORAGE_KEY)
  } catch {
    return null // storage blocked: the URL flag still works
  }
}

const demo = resolveDemoMode(params.get('demo'), readStoredDemo())
export const DEMO_MODE: boolean = demo.on
export const DEMO_MODE_SOURCE: DemoModeSource = demo.source

/** Saves the Settings choice and reloads, since every timer read DEMO_MODE at load. */
export function setStoredDemoMode(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(DEMO_STORAGE_KEY, '1')
    else window.localStorage.removeItem(DEMO_STORAGE_KEY)
  } catch {
    return // can't persist: leave the page as it is
  }
  window.location.reload()
}
export const DEBUG_OVERLAY: boolean = boolFlag('debug', false)
export const VOICE_MODE: VoiceMode = params.get('voice') === 'browser' ? 'browser' : 'elevenlabs'
export const PIP_CAMERA: boolean = boolFlag('pipcam', false)
