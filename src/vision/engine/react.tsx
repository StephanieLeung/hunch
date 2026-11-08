/**
 * React bindings for the vision engine. No DeepSpace imports.
 *
 *   const vision = useVisionEngine()             // engine + status, stops on unmount
 *   <button onClick={vision.start}>Start camera</button>
 *   <VisionView engine={vision.engine} className="rounded-lg" />
 *   useVisionEvents(vision.engine, (e) => { if (e.type === 'correction') play(e.correctionId) })
 *   const fps = useVisionSnapshot(vision.engine, (f) => f.fps)   // re-renders ~10×/s, not 30
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { VISION } from '../config'
import type { VisionEvent } from '../events'
import { createVisionEngine, type EngineStatus, type VisionEngine, type VisionEngineOptions } from './engine'
import type { Delegate } from '../pose'
import type { EngineFrame } from './types'

export interface UseVisionEngine {
  engine: VisionEngine
  status: EngineStatus
  delegate: Delegate | null
  error: Error | null
  /** Starts camera + model. Call from a click (camera permission prompt). Never throws: check `error`. */
  start(): Promise<void>
  stop(): void
}

/** Creates one engine for the component's lifetime and stops it on unmount. */
export function useVisionEngine(options?: VisionEngineOptions): UseVisionEngine {
  const [engine] = useState(() => createVisionEngine(options))
  const [status, setStatus] = useState<EngineStatus>(engine.status)
  const [delegate, setDelegate] = useState<Delegate | null>(null)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const off = engine.onStatus(setStatus)
    return () => {
      off()
      engine.stop()
    }
  }, [engine])

  const start = useCallback(async () => {
    setError(null)
    try {
      const info = await engine.start()
      setDelegate(info.delegate)
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)))
    }
  }, [engine])

  const stop = useCallback(() => engine.stop(), [engine])

  return { engine, status, delegate, error, start, stop }
}

/**
 * Mounts the engine's video + skeleton element. The element is plain DOM owned by
 * the engine, so popOutVision() can move it into a PiP window and back.
 */
export function VisionView({ engine, className }: { engine: VisionEngine; className?: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const view = engine.view
    el.appendChild(view)
    // Taking the <video> out of the page pauses it (one screen's VisionView handing it to the
    // next, e.g. the session's calibration → stretch), and a paused video stops the detection
    // loop. Resume both. A no-op before the camera starts.
    engine.refresh()
    return () => {
      if (view.parentElement === el) el.removeChild(view)
    }
  }, [engine])
  return <div ref={host} className={className} />
}

/** Subscribes to every VisionEvent. The handler can change between renders without resubscribing. */
export function useVisionEvents(engine: VisionEngine, handler: (event: VisionEvent) => void): void {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => engine.onEvent((e) => ref.current(e)), [engine])
}

/** Subscribes to every frame (30×/s: don't set React state in here; use useVisionSnapshot for UI). */
export function useVisionFrames(engine: VisionEngine, handler: (frame: EngineFrame) => void): void {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => engine.onFrame((f) => ref.current(f)), [engine])
}

/**
 * Re-renders with `read(frame)` at most every `intervalMs`. Use it for readouts:
 * task progress (engine.active.stretch?.state), fps, metrics. null until the first frame.
 */
export function useVisionSnapshot<T>(
  engine: VisionEngine,
  read: (frame: EngineFrame) => T,
  intervalMs: number = VISION.debug.readoutIntervalMs,
): T | null {
  const [value, setValue] = useState<T | null>(null)
  const readRef = useRef(read)
  useEffect(() => {
    readRef.current = read
  })
  useEffect(() => {
    let last = -Infinity
    return engine.onFrame((f) => {
      if (f.timestampMs - last < intervalMs) return
      last = f.timestampMs
      setValue(readRef.current(f))
    })
  }, [engine, intervalMs])
  return value
}
