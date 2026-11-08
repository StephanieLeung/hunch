/**
 * Whether the work-mode widget shows the camera. Off by default (the cat shows posture and
 * the video stays hidden behind the widget); remembered per browser once the user flips it.
 * `?pipcam=1` (PIP_CAMERA) forces it on for that page load.
 *
 * Browser storage can be missing or throw (private windows, blocked site data): reads fall
 * back to the default and writes are skipped, so the toggle still works for the session.
 */

import { useCallback, useState } from 'react'
import { PIP_CAMERA } from '../config'

export const CAMERA_PREFERENCE_KEY = 'hunch.workMode.showCamera'

export function readCameraPreference(): boolean {
  if (PIP_CAMERA) return true
  try {
    return globalThis.localStorage?.getItem(CAMERA_PREFERENCE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeCameraPreference(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(CAMERA_PREFERENCE_KEY, on ? '1' : '0')
  } catch {
    // Not persisted; the in-memory state still applies.
  }
}

/** [showCamera, toggle]: React state backed by the stored preference. */
export function useCameraPreference(): readonly [boolean, () => void] {
  const [on, setOn] = useState(readCameraPreference)
  const toggle = useCallback(() => {
    setOn((prev) => {
      writeCameraPreference(!prev)
      return !prev
    })
  }, [])
  return [on, toggle] as const
}
