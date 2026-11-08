/**
 * App flags. Defaults below, overridable per page load with URL query params,
 * so they can flip in the deployed app without a rebuild:
 *   ?demo=1            DEMO_MODE      shrink every timer to seconds
 *   ?debug=1           DEBUG_OVERLAY  skeleton + live metric readouts
 *   ?voice=elevenlabs  VOICE_MODE     ElevenLabs TTS for the dynamic intro/summary (static lines are
 *                                    always the committed ElevenLabs clips; browser mode speaks the
 *                                    dynamic text with free speechSynthesis)
 *   ?pipcam=1          PIP_CAMERA     show the camera in the work-mode widget (it's hidden by
 *                                    default); the fallback if hidden detection ever stalls
 *
 * Read once at module load; the SPA keeps them for the rest of the session.
 */

export type VoiceMode = 'browser' | 'elevenlabs'

const params =
  typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)

function boolFlag(name: string, fallback: boolean): boolean {
  const v = params.get(name)
  if (v === null) return fallback
  return v === '' || v === '1' || v === 'true'
}

export const DEMO_MODE: boolean = boolFlag('demo', false)
export const DEBUG_OVERLAY: boolean = boolFlag('debug', false)
export const VOICE_MODE: VoiceMode = params.get('voice') === 'elevenlabs' ? 'elevenlabs' : 'browser'
export const PIP_CAMERA: boolean = boolFlag('pipcam', false)
