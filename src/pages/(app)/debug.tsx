/**
 * Vision debug page: camera + skeleton + live metrics, calibration, slouch
 * detector and a landmark-fixture recorder. Used to tune src/vision/config.ts.
 *
 * Privacy: video stays in this page. Fixtures are landmark numbers only and
 * are downloaded locally, never uploaded.
 */

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui'
import { DEMO_MODE } from '@/config'
import { baselineFromSamples, summarizeDrift, type DriftSummary } from '@/vision/calibration'
import { VISION, type SlouchMetricKey } from '@/vision/config'
import { drawSkeleton, MetricReadout } from '@/vision/DebugOverlay'
import type { VisionEvent } from '@/vision/events'
import { computeMetrics, type Landmark, type PostureMetrics } from '@/vision/metrics'
import { loadPoseLandmarker, startCamera, startPoseLoop, stopCamera, type Delegate, type PoseFrame } from '@/vision/pose'
import { createSlouchDetector, type Baseline, type SlouchDetector } from '@/vision/slouch'
import { createMetricsSmoother } from '@/vision/smoothing'

type Status = 'idle' | 'loading' | 'running' | 'error'
type CapturePhase = 'upright' | 'natural'

interface Capture {
  phase: CapturePhase
  startedAt: number
  samples: PostureMetrics[]
}

interface Recording {
  label: string
  startedAt: number
  aspect: number
  frames: { t: number; landmarks: Landmark[] | null }[]
}

interface Readout {
  fps: number
  detected: boolean
  raw: PostureMetrics | null
  smoothed: PostureMetrics | null
  reasons: SlouchMetricKey[]
  slouching: boolean
  badForMs: number
  capture: { phase: CapturePhase; remainingMs: number } | null
  recordingMs: number | null
}

const EMPTY_READOUT: Readout = {
  fps: 0,
  detected: false,
  raw: null,
  smoothed: null,
  reasons: [],
  slouching: false,
  badForMs: 0,
  capture: null,
  recordingMs: null,
}

function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export default function VisionDebugPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const stopLoopRef = useRef<(() => void) | null>(null)

  // Loop state lives in refs so the per-frame callback never goes stale.
  const smootherRef = useRef(createMetricsSmoother())
  const detectorRef = useRef<SlouchDetector | null>(null)
  const baselineRef = useRef<Baseline | null>(null)
  const captureRef = useRef<Capture | null>(null)
  const recordingRef = useRef<Recording | null>(null)
  const lastReadoutRef = useRef(0)

  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string | null>(null)
  const [delegate, setDelegate] = useState<Delegate | null>(null)
  const [readout, setReadout] = useState<Readout>(EMPTY_READOUT)
  const [baseline, setBaseline] = useState<Baseline | null>(null)
  const [drift, setDrift] = useState<DriftSummary | null>(null)
  const [events, setEvents] = useState<{ at: string; event: VisionEvent }[]>([])
  const [fixtureLabel, setFixtureLabel] = useState('upright')

  useEffect(() => {
    return () => {
      stopLoopRef.current?.()
      stopCamera(streamRef.current)
    }
  }, [])

  function applyBaseline(b: Baseline | null) {
    baselineRef.current = b
    detectorRef.current = b ? createSlouchDetector(b) : null
    setBaseline(b)
  }

  function finishCapture(cap: Capture, now: number) {
    if (cap.phase === 'upright') {
      const b = baselineFromSamples(cap.samples)
      if (!b) {
        captureRef.current = null
        setError(`Calibration failed: only ${cap.samples.length} usable frames. Make sure ears and shoulders are visible.`)
        return
      }
      applyBaseline(b)
      captureRef.current = { phase: 'natural', startedAt: now, samples: [] }
    } else {
      captureRef.current = null
      if (baselineRef.current) setDrift(summarizeDrift(cap.samples, baselineRef.current))
    }
  }

  function onFrame(frame: PoseFrame) {
    const now = frame.timestampMs
    const canvas = canvasRef.current
    const video = videoRef.current
    if (canvas && video) {
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (ctx) drawSkeleton(ctx, frame.landmarks)
    }

    const rec = recordingRef.current
    if (rec) {
      rec.frames.push({ t: Math.round(now - rec.startedAt), landmarks: frame.landmarks })
      if (now - rec.startedAt >= VISION.debug.fixtureRecordMs) {
        recordingRef.current = null
        downloadJson(`${rec.label || 'fixture'}.json`, {
          label: rec.label,
          aspect: rec.aspect,
          recordedAt: new Date().toISOString(),
          frames: rec.frames,
        })
      }
    }

    const raw = frame.landmarks ? computeMetrics(frame.landmarks, frame.aspect) : null
    const smoothed = raw ? smootherRef.current.update(raw, now) : smootherRef.current.current

    const cap = captureRef.current
    if (cap) {
      const elapsed = now - cap.startedAt
      if (raw && elapsed >= VISION.calibration.settleMs) cap.samples.push(raw)
      const total = cap.phase === 'upright' ? VISION.calibration.uprightMs : VISION.calibration.naturalMs
      if (elapsed >= total) finishCapture(cap, now)
    }

    const detector = detectorRef.current
    if (detector && raw && smoothed) {
      const evs = detector.update(smoothed, now)
      if (evs.length) {
        const at = new Date().toLocaleTimeString()
        setEvents((prev) => [...evs.map((event) => ({ at, event })), ...prev].slice(0, VISION.debug.maxEventLog))
      }
    }

    if (now - lastReadoutRef.current >= VISION.debug.readoutIntervalMs) {
      lastReadoutRef.current = now
      const c = captureRef.current
      const st = detector?.state
      setReadout({
        fps: frame.fps,
        detected: !!frame.landmarks,
        raw,
        smoothed,
        reasons: st?.reasons ?? [],
        slouching: st?.slouching ?? false,
        badForMs: st?.badForMs ?? 0,
        capture: c
          ? {
              phase: c.phase,
              remainingMs:
                (c.phase === 'upright' ? VISION.calibration.uprightMs : VISION.calibration.naturalMs) -
                (now - c.startedAt),
            }
          : null,
        recordingMs: recordingRef.current ? now - recordingRef.current.startedAt : null,
      })
    }
  }

  async function start() {
    const video = videoRef.current
    if (!video) return
    setStatus('loading')
    setError(null)
    try {
      const [{ landmarker, delegate: d }, stream] = await Promise.all([loadPoseLandmarker(), startCamera(video)])
      streamRef.current = stream
      setDelegate(d)
      stopLoopRef.current = startPoseLoop(video, landmarker, onFrame)
      setStatus('running')
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : String(err))
      setStatus('error')
    }
  }

  function stop() {
    stopLoopRef.current?.()
    stopLoopRef.current = null
    stopCamera(streamRef.current)
    streamRef.current = null
    captureRef.current = null
    recordingRef.current = null
    setStatus('idle')
    setReadout(EMPTY_READOUT)
  }

  function calibrate() {
    setError(null)
    setDrift(null)
    applyBaseline(null)
    smootherRef.current.reset()
    captureRef.current = { phase: 'upright', startedAt: performance.now(), samples: [] }
  }

  function record() {
    const video = videoRef.current
    if (!video) return
    recordingRef.current = {
      label: fixtureLabel.trim().replace(/[^\w-]+/g, '_'),
      startedAt: performance.now(),
      aspect: video.videoWidth / video.videoHeight,
      frames: [],
    }
  }

  const running = status === 'running'
  const busy = !!readout.capture || readout.recordingMs !== null
  const sustainPct = Math.min(100, (readout.badForMs / VISION.slouch.sustainMs) * 100)

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 text-foreground">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Vision debug</h1>
        <span className="font-mono text-xs text-muted-foreground">
          {status}
          {delegate && ` · ${delegate}`}
          {running && ` · ${readout.fps.toFixed(0)} fps`}
          {running && !readout.detected && ' · no person'}
          {DEMO_MODE && ' · DEMO_MODE'}
        </span>
        <div className="ml-auto flex gap-2">
          {running ? (
            <Button variant="outline" onClick={stop}>
              Stop camera
            </Button>
          ) : (
            <Button onClick={start} loading={status === 'loading'}>
              Start camera
            </Button>
          )}
        </div>
      </header>

      {error && <p className="rounded-md border border-red-500/50 p-2 text-sm text-red-500">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="relative overflow-hidden rounded-lg bg-black">
          {/* Mirrored selfie view; landmarks stay in raw (unmirrored) coordinates. */}
          <video ref={videoRef} className="block w-full -scale-x-100" muted playsInline />
          <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100" />
          {readout.capture && (
            <div className="absolute inset-x-0 top-0 bg-black/60 p-3 text-center text-white">
              <div className="text-lg font-semibold">
                {readout.capture.phase === 'upright' ? 'Sit up straight' : 'Now sit naturally and work'}
              </div>
              <div className="font-mono text-sm">{Math.max(0, readout.capture.remainingMs / 1000).toFixed(1)}s</div>
            </div>
          )}
          {readout.recordingMs !== null && (
            <div className="absolute right-2 bottom-2 rounded bg-red-600 px-2 py-1 font-mono text-xs text-white">
              REC {(readout.recordingMs / 1000).toFixed(1)}s
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <section className="rounded-lg border p-3">
            <MetricReadout raw={readout.raw} smoothed={readout.smoothed} baseline={baseline} reasons={readout.reasons} />
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Calibration</h2>
              <Button size="sm" className="ml-auto" onClick={calibrate} disabled={!running || busy}>
                {baseline ? 'Recalibrate' : 'Calibrate'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {(VISION.calibration.uprightMs / 1000).toFixed(0)}s upright → baseline, then{' '}
              {(VISION.calibration.naturalMs / 1000).toFixed(0)}s natural → drift summary.
            </p>
            {drift && (
              <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-[11px]">
                {JSON.stringify(drift, (_k, v: unknown) => (typeof v === 'number' ? Number(v.toFixed(3)) : v), 2)}
              </pre>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Slouch detector</h2>
              <span
                className={`ml-auto rounded px-2 py-0.5 text-xs ${readout.slouching ? 'bg-red-500 text-white' : 'bg-muted'}`}
              >
                {baseline ? (readout.slouching ? 'SLOUCHING' : 'ok') : 'needs baseline'}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded bg-muted">
              <div className="h-full bg-amber-500 transition-[width]" style={{ width: `${sustainPct}%` }} />
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              bad for {(readout.badForMs / 1000).toFixed(1)}s / {(VISION.slouch.sustainMs / 1000).toFixed(0)}s
              {readout.reasons.length > 0 && ` · ${readout.reasons.join(', ')}`}
            </p>
            <ul className="max-h-32 overflow-auto font-mono text-xs">
              {events.map((e, i) => (
                <li key={i}>
                  {e.at} {e.event.type}
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-3">
            <h2 className="text-sm font-semibold">Record fixture</h2>
            <div className="flex gap-2">
              <input
                className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-sm"
                value={fixtureLabel}
                onChange={(e) => setFixtureLabel(e.target.value)}
                placeholder="label, e.g. stephanie_slouch"
              />
              <Button size="sm" variant="outline" onClick={record} disabled={!running || busy}>
                Record {(VISION.debug.fixtureRecordMs / 1000).toFixed(0)}s
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Downloads landmark JSON locally (no images). Drop it in tests/fixtures/.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
