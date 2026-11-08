/**
 * A camera error from starting the vision engine, in the coach's words: what went wrong and what
 * to do. The browser's own message ("Could not start video source") goes to the console, so a
 * failure at the demo still leaves a clue, but people never see it.
 */
export interface CameraProblem {
  title: string
  body: string
}

/** Pure (safe to call while rendering). Log the raw error once with `logCameraError`. */
export function cameraProblem(error: unknown, action: 'start' | 'restart' = 'start'): CameraProblem {
  // getUserMedia rejects with a DOMException. Anything else is the pose model failing to load.
  if (error && !(error instanceof DOMException)) {
    return { title: "Pose detection didn't load", body: 'Reload the page, then try again.' }
  }
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        title: 'The camera is blocked',
        body: 'Allow camera access from the icon in your address bar, then try again.',
      }
    case 'NotFoundError':
    case 'OverconstrainedError':
      return { title: "We couldn't find a camera", body: 'Plug one in or turn it on, then try again.' }
    case 'NotReadableError':
    case 'AbortError':
      return {
        title: 'Another app is using the camera',
        body: 'Close it (a video call, maybe), then try again.',
      }
    default:
      return {
        title: action === 'restart' ? "The camera didn't come back" : "The camera didn't start",
        body: 'Check that nothing else is using it, then try again.',
      }
  }
}

export function logCameraError(error: unknown): void {
  if (error) console.warn('[hunch] camera / pose detection failed to start:', error)
}

/** The same, as one line for pages that show it as text. Logs the raw error, so call it once. */
export function cameraErrorCopy(error: unknown, action: 'start' | 'restart' = 'start'): string {
  logCameraError(error)
  const { title, body } = cameraProblem(error, action)
  return `${title}. ${body}`
}
