/**
 * A Document Picture-in-Picture window as React state, to render into with a portal:
 *
 *   const pip = usePipWindow()
 *   await pip.open(WORK_MODE.pip, 'Hunch')                 // from a click
 *   {pip.window && createPortal(<Widget />, pip.window.document.body)}
 *
 * React listens for events on portal containers, so clicks inside the PiP
 * window reach the component's handlers. `window` goes back to null when the
 * user closes the PiP window, and it's closed on unmount. No DeepSpace imports.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { isPipSupported, openPipWindow } from './pip'

export interface UsePipWindow {
  /** The open PiP window, or null. */
  window: Window | null
  /** Document PiP exists in this browser (Chromium only). */
  supported: boolean
  /** Opens it (or reuses an open one). Needs a user gesture. Rejects if the browser refuses. */
  open(size: { width: number; height: number }, title?: string): Promise<Window>
  close(): void
}

export function usePipWindow(): UsePipWindow {
  const [win, setWin] = useState<Window | null>(null)
  const winRef = useRef<Window | null>(null)
  const [supported] = useState(isPipSupported)

  const open = useCallback(async (size: { width: number; height: number }, title?: string) => {
    const pip = await openPipWindow(size.width, size.height, title)
    if (winRef.current !== pip) {
      winRef.current = pip
      pip.addEventListener(
        'pagehide',
        () => {
          if (winRef.current !== pip) return
          winRef.current = null
          setWin(null)
        },
        { once: true },
      )
    }
    setWin(pip)
    return pip
  }, [])

  const close = useCallback(() => winRef.current?.close(), [])

  useEffect(() => () => winRef.current?.close(), [])

  return { window: win, supported, open, close }
}
