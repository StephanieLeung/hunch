/**
 * Vision debug page: camera + skeleton + live metrics, calibration, slouch
 * detector and a landmark-fixture recorder. Used to tune src/vision/config.ts.
 *
 * Background test (the hour-3 risk): "Pop out" moves the video + skeleton into
 * a Document Picture-in-Picture window and restarts the detection loop there.
 * Hide this tab for 10 minutes; when it's visible again the run is judged.
 *
 * Privacy: video stays in this page. Fixtures are landmark numbers only and
 * are downloaded locally, never uploaded.
 */

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui'
import { DEMO_MODE } from '@/config'
import {
  createFrontCalibration,
  type CapturePhase,
  type DriftSummary,
  type FrontCalibration,
} from '@/vision/calibration'
import { VISION, type SlouchMetricKey } from '@/vision/config'
import { drawSkeleton, MetricReadout } from '@/vision/DebugOverlay'
import type { VisionEvent } from '@/vision/events'
import { createFrameStats, type HiddenRun } from '@/vision/frame-stats'
import { computeMetrics, type Landmark, type PostureMetrics } from '@/vision/metrics'
import {
  loadPoseLandmarker,
  startCamera,
  startPoseLoop,
  stopCamera,
  type Delegate,
  type LoadedLandmarker,
  type PoseFrame,
} from '@/vision/pose'
import { createSlouchDetector, type Baseline, type SlouchDetector } from '@/vision/slouch'
import { createMetricsSmoother } from '@/vision/smoothing'
import {
  createStretchRunner,
  STRETCH_DETECTORS,
  ENABLED_STRETCH_IDS,
  type Side,
  type StretchRunner,
  type StretchRunnerState,
  type VisionStretchId,
} from '@/vision/stretches'
import voiceLines from '@/voice/voice-lines.json'
import { currentPipWindow, isPipSupported, openPipWindow } from '@/workmode/pip'

type Status = 'idle' | 'loading' | 'running' | 'error'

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

interface BackgroundRun extends HiddenRun {
  /** Whether the PiP window was open for the whole hidden period, none of it, or only part. */
  pip: 'whole' | 'none' | 'partly'
  endedAt: string
}

const PIP_LABEL: Record<BackgroundRun['pip'], string> = {
  whole: 'PiP',
  none: 'no PiP',
  partly: 'PiP opened/closed while hidden: not a valid test',
}

function formatDuration(ms: number) {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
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

/**
 * Debug only (the real player is src/voice/player.ts): plays the pre-generated ElevenLabs
 * clip public/audio/<id>.mp3, falling back to the free browser voice if it's missing.
 */
function playLine(id: string, text: string) {
  const speakFallback = () => window.speechSynthesis?.speak(new SpeechSynthesisUtterance(text))
  const audio = new Audio(`/audio/${id}.mp3`)
  audio.addEventListener('error', speakFallback, { once: true })
  audio.play().catch(speakFallback)
}

function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Revoking synchronously can cancel the download before it starts.
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export default function VisionDebugPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const stopLoopRef = useRef<(() => void) | null>(null)
  /** False once the page unmounts, so an in-flight start() turns the camera back off. */
  const mountedRef = useRef(false)
  const landmarkerRef = useRef<LoadedLandmarker | null>(null)
  /** The video + canvas container that moves into the PiP window, and its home in this page. */
  const stageRef = useRef<HTMLDivElement>(null)
  const stageHomeRef = useRef<HTMLDivElement>(null)
  const pipOpenRef = useRef(false)
  /** PiP state when the current hidden run started, and whether it changed during the run. */
  const pipAtHideRef = useRef(false)
  const pipChangedWhileHiddenRef = useRef(false)
  const statsRef = useRef(createFrameStats())

  // Loop state lives in refs so the per-frame callback never goes stale.
  const smootherRef = useRef(createMetricsSmoother())
  const detectorRef = useRef<SlouchDetector | null>(null)
  const baselineRef = useRef<Baseline | null>(null)
  const stretchRunnerRef = useRef<StretchRunner | null>(null)
  const speakRef = useRef(true)
  const captureRef = useRef<FrontCalibration | null>(null)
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
  const [stretchId, setStretchId] = useState<VisionStretchId>('neck_tilt')
  const [stretchSide, setStretchSide] = useState<Side>('left')
  const [stretchState, setStretchState] = useState<StretchRunnerState | null>(null)
  const [stretchEvents, setStretchEvents] = useState<{ at: string; text: string }[]>([])
  const [speak, setSpeak] = useState(true)
  const [pipOpen, setPipOpen] = useState(false)
  const [hiddenNow, setHiddenNow] = useState<HiddenRun | null>(null)
  const [runs, setRuns] = useState<BackgroundRun[]>([])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopLoopRef.current?.()
      stopCamera(streamRef.current)
      currentPipWindow()?.close()
    }
  }, [])

  // Background test: a run starts when this tab is hidden and is judged when it's visible again.
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden'
      if (hidden && !statsRef.current.current(performance.now())) {
        pipAtHideRef.current = pipOpenRef.current
        pipChangedWhileHiddenRef.current = false
      }
      const run = statsRef.current.setHidden(hidden, performance.now())
      if (run) {
        const pip: BackgroundRun['pip'] = pipChangedWhileHiddenRef.current
          ? 'partly'
          : pipAtHideRef.current
            ? 'whole'
            : 'none'
        const entry = { ...run, pip, endedAt: new Date().toLocaleTimeString() }
        setRuns((prev) => [entry, ...prev].slice(0, VISION.debug.maxEventLog))
        setHiddenNow(null)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  function applyBaseline(b: Baseline | null) {
    baselineRef.current = b
    detectorRef.current = b ? createSlouchDetector(b) : null
    setBaseline(b)
  }

  /** Runs the stretch test for this frame; returns whether the skeleton should show "in position". */
  function updateStretch(frame: PoseFrame): boolean | null {
    const runner = stretchRunnerRef.current
    if (!runner) return null
    const evs = runner.update(frame.landmarks, frame.aspect, frame.timestampMs)
    if (evs.length) {
      const at = new Date().toLocaleTimeString()
      const lines = evs.map((e) => {
        if (e.type === 'correction') {
          const line = (voiceLines as Record<string, string>)[e.correctionId] ?? ''
          if (speakRef.current && line) playLine(e.correctionId, line)
          return { at, text: `correction ${e.correctionId}: "${line}"` }
        }
        if (e.type === 'rep') return { at, text: `rep ${e.count}` }
        return { at, text: e.type }
      })
      setStretchEvents((prev) => [...lines.reverse(), ...prev].slice(0, VISION.debug.maxEventLog))
    }
    return runner.state.ready ? runner.state.inPosition : null
  }

  function startStretch() {
    const stretch = STRETCH_DETECTORS[stretchId]
    stretchRunnerRef.current = createStretchRunner({
      stretch,
      side: stretch.sided ? stretchSide : null,
      holdMs: VISION.debug.stretchHoldMs,
      targetReps: VISION.debug.stretchTargetReps,
      // Without a calibration, the runner captures rest from the first frames: sit neutral when you press Start.
      baseline: baselineRef.current,
    })
    setStretchEvents([])
    setStretchState(stretchRunnerRef.current.state)
  }

  function stopStretch() {
    stretchRunnerRef.current = null
    window.speechSynthesis?.cancel()
    setStretchState(null)
  }

  function onFrame(frame: PoseFrame) {
    const now = frame.timestampMs
    statsRef.current.frame(now)
    const stretchIn = updateStretch(frame)
    const canvas = canvasRef.current
    const video = videoRef.current
    if (canvas && video) {
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      // During a stretch test: green = in position, orange = not yet.
      const color = stretchIn === null ? undefined : stretchIn ? '#22c55e' : '#f97316'
      if (ctx) drawSkeleton(ctx, frame.landmarks, { color })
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
      // Smoothed, like the slouch detector: the thresholds were tuned on smoothed values.
      for (const ev of cap.update(raw ? smoothed : null, now)) {
        if (ev.type === 'baseline') {
          applyBaseline(ev.baseline)
        } else if (ev.type === 'failed') {
          captureRef.current = null
          setError(
            `Calibration failed: only ${ev.samples} usable frames while sitting ${ev.phase}. Make sure ears and shoulders are visible.`,
          )
        } else {
          captureRef.current = null
          setDrift(ev.summary)
        }
      }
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
      if (stretchRunnerRef.current) setStretchState(stretchRunnerRef.current.state)
      const c = captureRef.current?.state
      const st = detector?.state
      setReadout({
        fps: frame.fps,
        detected: !!frame.landmarks,
        raw,
        smoothed,
        reasons: st?.reasons ?? [],
        slouching: st?.slouching ?? false,
        badForMs: st?.badForMs ?? 0,
        capture: c && (c.phase === 'upright' || c.phase === 'natural') ? { phase: c.phase, remainingMs: c.remainingMs } : null,
        recordingMs: recordingRef.current ? now - recordingRef.current.startedAt : null,
      })
      setHiddenNow(statsRef.current.current(now))
    }
  }

  /** (Re)starts detection on the video wherever it currently lives (page or PiP window). */
  function restartLoop() {
    const video = videoRef.current
    const loaded = landmarkerRef.current
    stopLoopRef.current?.()
    stopLoopRef.current = null
    if (!video || !loaded || !streamRef.current) return
    // Moving a media element between documents can pause it.
    video.play().catch(() => {})
    stopLoopRef.current = startPoseLoop(video, loaded.landmarker, onFrame)
  }

  async function popOut() {
    const stage = stageRef.current
    if (!stage) return
    try {
      const { pipWidth, pipHeight } = VISION.debug.background
      const pip = await openPipWindow(pipWidth, pipHeight)
      pip.document.body.className = 'm-0 bg-black'
      pip.document.body.appendChild(stage)
      pipOpenRef.current = true
      if (document.hidden) pipChangedWhileHiddenRef.current = true
      setPipOpen(true)
      restartLoop()
      pip.addEventListener(
        'pagehide',
        () => {
          stageHomeRef.current?.appendChild(stage)
          pipOpenRef.current = false
          if (document.hidden) pipChangedWhileHiddenRef.current = true
          setPipOpen(false)
          restartLoop()
        },
        { once: true },
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function start() {
    const video = videoRef.current
    if (!video) return
    setStatus('loading')
    setError(null)
    const camera = startCamera(video)
    try {
      const [{ landmarker, delegate: d }, stream] = await Promise.all([loadPoseLandmarker(), camera])
      // Left the page while the model loaded: the unmount cleanup already ran, so stop here.
      if (!mountedRef.current) {
        stopCamera(stream)
        return
      }
      streamRef.current = stream
      landmarkerRef.current = { landmarker, delegate: d }
      setDelegate(d)
      stopLoopRef.current = startPoseLoop(video, landmarker, onFrame)
      setStatus('running')
    } catch (err) {
      // The camera may have started even though the model failed: turn it back off.
      camera.then(stopCamera, () => {})
      console.error(err)
      setError(err instanceof Error ? err.message : String(err))
      setStatus('error')
    }
  }

  function stop() {
    currentPipWindow()?.close()
    stopLoopRef.current?.()
    stopLoopRef.current = null
    stopCamera(streamRef.current)
    streamRef.current = null
    captureRef.current = null
    recordingRef.current = null
    stopStretch()
    setStatus('idle')
    setReadout(EMPTY_READOUT)
  }

  function calibrate() {
    setError(null)
    setDrift(null)
    applyBaseline(null)
    smootherRef.current.reset()
    captureRef.current = createFrontCalibration()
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
        <div className="flex flex-col gap-2">
          {pipOpen && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Camera is in the Picture-in-Picture window. Close it to bring the video back.
            </p>
          )}
          {/* The stage moves into the PiP window on "Pop out" and back on close. Its home div
              must have no other React children, or React would insert next to a node that's gone. */}
          <div ref={stageHomeRef}>
          <div ref={stageRef} className="relative overflow-hidden rounded-lg bg-black">
          {/* Mirrored selfie view; landmarks stay in raw (unmirrored) coordinates. */}
          <video ref={videoRef} className="block w-full -scale-x-100" muted playsInline />
          <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100" />
          {running && (
            <div className="absolute top-2 left-2 rounded bg-black/60 px-2 py-0.5 font-mono text-xs text-white">
              {readout.fps.toFixed(0)} fps
              {baseline && (readout.slouching ? ' · SLOUCHING' : ' · ok')}
              {hiddenNow && ` · tab hidden ${formatDuration(hiddenNow.durationMs)}`}
            </div>
          )}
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
          </div>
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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">Stretch test</h2>
              <select
                className="rounded-md border bg-background px-2 py-1 text-sm"
                value={stretchId}
                onChange={(e) => setStretchId(e.target.value as VisionStretchId)}
                disabled={!!stretchState}
              >
                {ENABLED_STRETCH_IDS.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              {STRETCH_DETECTORS[stretchId].sided && (
                <select
                  className="rounded-md border bg-background px-2 py-1 text-sm"
                  value={stretchSide}
                  onChange={(e) => setStretchSide(e.target.value as Side)}
                  disabled={!!stretchState}
                >
                  <option value="left">left</option>
                  <option value="right">right</option>
                </select>
              )}
              {stretchState ? (
                <Button size="sm" variant="outline" className="ml-auto" onClick={stopStretch}>
                  Stop
                </Button>
              ) : (
                <Button size="sm" className="ml-auto" onClick={startStretch} disabled={!running}>
                  Start
                </Button>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={speak}
                onChange={(e) => {
                  setSpeak(e.target.checked)
                  speakRef.current = e.target.checked
                }}
              />
              Speak corrections (ElevenLabs clips, browser voice if missing)
            </label>
            {!baseline && (
              <p className="text-xs text-muted-foreground">
                No calibration: sit neutral when you press Start, the first frames become the reference.
              </p>
            )}
            {stretchState && (
              <>
                <div className="h-2 overflow-hidden rounded bg-muted">
                  <div
                    className={`h-full transition-[width] ${stretchState.inPosition ? 'bg-green-500' : 'bg-orange-500'}`}
                    style={{
                      width: `${
                        STRETCH_DETECTORS[stretchId].kind === 'reps'
                          ? (stretchState.reps / stretchState.targetReps) * 100
                          : (stretchState.heldMs / stretchState.holdMs) * 100
                      }%`,
                    }}
                  />
                </div>
                <p className="font-mono text-xs">
                  {!stretchState.ready
                    ? 'capturing rest…'
                    : stretchState.done
                      ? 'DONE'
                      : stretchState.inPosition
                        ? 'IN POSITION'
                        : 'out of position'}
                  {STRETCH_DETECTORS[stretchId].kind === 'reps'
                    ? ` · reps ${stretchState.reps}/${stretchState.targetReps}`
                    : ` · held ${(stretchState.heldMs / 1000).toFixed(1)}s / ${(stretchState.holdMs / 1000).toFixed(0)}s`}
                  {stretchState.level !== null && ` · level ${(stretchState.level * 100).toFixed(1)}%`}
                </p>
                {stretchState.failing.length > 0 && (
                  <p className="font-mono text-xs text-orange-500">failing: {stretchState.failing.join(', ')}</p>
                )}
                {stretchState.measures && (
                  // Live raw measurements: compare against VISION.stretches.<stretch> in src/vision/config.ts.
                  <p className="font-mono text-xs text-muted-foreground">
                    {Object.entries(stretchState.measures)
                      .map(([k, v]) => `${k} ${Number.isFinite(v) ? v.toFixed(2) : '—'}`)
                      .join(' · ')}
                  </p>
                )}
                <ul className="max-h-32 overflow-auto font-mono text-xs">
                  {stretchEvents.map((e, i) => (
                    <li key={i}>
                      {e.at} {e.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Background test</h2>
              {pipOpen ? (
                <Button size="sm" variant="outline" className="ml-auto" onClick={() => currentPipWindow()?.close()}>
                  Close PiP
                </Button>
              ) : (
                <Button size="sm" className="ml-auto" onClick={popOut} disabled={!running || !isPipSupported()}>
                  Pop out
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {isPipSupported()
                ? `Pop out, then switch to another tab (or minimize this window) for ${formatDuration(
                    VISION.debug.background.passHiddenMs,
                  )}. Pass = ≥ ${VISION.debug.background.minFps} fps and no gap over ${
                    VISION.debug.background.maxGapMs
                  } ms while hidden.`
                : 'Document Picture-in-Picture is not available in this browser. Use desktop Chrome.'}
            </p>
            <ul className="max-h-40 overflow-auto font-mono text-xs">
              {runs.map((r, i) => (
                <li key={i} className={r.passed ? 'text-green-600' : r.complete ? 'text-red-500' : 'text-muted-foreground'}>
                  {r.endedAt} {r.passed ? 'PASS' : r.complete ? 'FAIL' : 'too short'} · hidden {formatDuration(r.durationMs)}{' '}
                  · {r.fps.toFixed(1)} fps · max gap {Math.round(r.maxGapMs)} ms · {r.frames} frames
                  {` · ${PIP_LABEL[r.pip]}`}
                  {r.bucketFps.length > 1 && (
                    <div className="pl-4 text-muted-foreground">
                      fps per {VISION.debug.background.bucketMs / 60_000} min:{' '}
                      {r.bucketFps.map((f) => f.toFixed(1)).join(' → ')}
                    </div>
                  )}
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
