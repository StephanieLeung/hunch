/**
 * A camera error from getUserMedia, in the coach's words: what went wrong and what to do.
 * The browser's own message ("Could not start video source") is for the console, not people.
 */
export function cameraErrorCopy(error: unknown, action: 'start' | 'restart' = 'start'): string {
  const name = error instanceof Error ? error.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'The camera is blocked. Allow it from the icon in your address bar, then try again.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return "We couldn't find a camera. Plug one in or turn it on, then try again."
    case 'NotReadableError':
    case 'AbortError':
      return 'Another app is using the camera. Close it (a video call, maybe), then try again.'
    default:
      return action === 'restart'
        ? "The camera didn't come back. Check that nothing else is using it, then try again."
        : "The camera didn't start. Check that nothing else is using it, then try again."
  }
}
