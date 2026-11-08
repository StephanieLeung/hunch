/**
 * Document Picture-in-Picture helper: opens an always-on-top window that can
 * hold real DOM (our <video> + skeleton canvas), styled like the app.
 * Chromium only, and requestWindow() must be called from a user gesture.
 *
 * Why the video moves into this window: Chrome pauses rAF and throttles
 * timers in a hidden tab, but the PiP window stays visible, so a detection
 * loop paced from it (the video's requestVideoFrameCallback, or this window's
 * rAF in work mode, where the video sits hidden) keeps running.
 */

interface DocumentPictureInPictureOptions {
  width?: number
  height?: number
  disallowReturnToOpener?: boolean
  preferInitialWindowPlacement?: boolean
}

interface DocumentPictureInPicture extends EventTarget {
  requestWindow(options?: DocumentPictureInPictureOptions): Promise<Window>
  readonly window: Window | null
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture
  }
}

export function isPipSupported(): boolean {
  return typeof window !== 'undefined' && 'documentPictureInPicture' in window
}

/** The open PiP window, if any. */
export function currentPipWindow(): Window | null {
  return window.documentPictureInPicture?.window ?? null
}

/** Copies the app's stylesheets (Tailwind etc.) and theme classes into the PiP document. */
function copyStyles(target: Document): void {
  // The PiP document starts as about:blank: give it the app's base URL first, so relative
  // stylesheet hrefs (/assets/*.css in a build) and font URLs inside the CSS still resolve.
  const base = target.createElement('base')
  base.href = document.baseURI
  target.head.appendChild(base)
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    target.head.appendChild(node.cloneNode(true))
  }
  target.documentElement.className = document.documentElement.className
  for (const attr of document.documentElement.getAttributeNames()) {
    if (attr.startsWith('data-')) {
      target.documentElement.setAttribute(attr, document.documentElement.getAttribute(attr) ?? '')
    }
  }
}

/** Opens (or reuses) the PiP window. Call from a click handler. */
export async function openPipWindow(width: number, height: number, title?: string): Promise<Window> {
  const api = window.documentPictureInPicture
  if (!api) throw new Error('Document Picture-in-Picture is not supported in this browser (use Chrome).')
  const existing = api.window
  if (existing) return existing
  const pip = await api.requestWindow({ width, height })
  copyStyles(pip.document)
  Object.assign(pip.document.body.style, { margin: '0', overflow: 'hidden' })
  if (title) pip.document.title = title
  return pip
}
