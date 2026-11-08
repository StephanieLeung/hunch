/**
 * Moves the vision engine's video + skeleton into an always-on-top
 * Picture-in-Picture window, so detection keeps running while the app tab is
 * hidden (tested: 10 min hidden, no stalls). Closing the PiP window moves it back.
 *
 *   const pip = await popOutVision(engine, { onClose: () => setPipOpen(false) })   // from a click
 *   pip.close()
 */

import { VISION } from '../vision/config'
import type { VisionEngine } from '../vision/engine'
import { isPipSupported, openPipWindow } from './pip'

export interface PopOutOptions {
  width?: number
  height?: number
  /** Called after the PiP window closes and the view is back in the page. */
  onClose?: () => void
}

export interface VisionPip {
  readonly window: Window
  close(): void
}

export { isPipSupported }

export async function popOutVision(
  engine: VisionEngine,
  {
    width = VISION.debug.background.pipWidth,
    height = VISION.debug.background.pipHeight,
    onClose,
  }: PopOutOptions = {},
): Promise<VisionPip> {
  const view = engine.view
  // Remember where the view lives so it goes back to the same place.
  const home = view.parentElement
  const next = view.nextSibling

  const pip = await openPipWindow(width, height)
  Object.assign(pip.document.body.style, { margin: '0', background: '#000' })
  pip.document.body.appendChild(view)
  engine.refresh()

  pip.addEventListener(
    'pagehide',
    () => {
      if (home?.isConnected) home.insertBefore(view, next?.parentNode === home ? next : null)
      engine.refresh()
      onClose?.()
    },
    { once: true },
  )

  return { window: pip, close: () => pip.close() }
}
