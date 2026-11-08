/**
 * Vision debug page: camera + skeleton + live metrics, calibration, slouch
 * detector, stretch test, background (PiP) test and a landmark-fixture recorder.
 * Used to tune src/vision/config.ts.
 *
 * Built on the vision engine (src/vision/engine), the same API the app pages use:
 * this page is also its reference example.
 *
 * Background test (the hour-3 risk): "Pop out" moves the video + skeleton into
 * a Document Picture-in-Picture window. Hide this tab for 10 minutes; when it's
 * visible again the run is judged.
 *
 * Privacy: video stays in this page. Fixtures are landmark numbers only and
 * are downloaded locally, never uploaded.
 */

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui'
import { DEMO_MODE } from '@/config'
import type { CapturePhase } from '@/vision/calibration'
import { VISION, type SlouchMetricKey } from '@/vision/config'
import { MetricReadout } from '@/vision/DebugOverlay'
import {
  ENABLED_STRETCH_IDS,
  STRETCH_DETECTORS,
  useVisionEngine,
  useVisionEvents,
  useVisionFrames,
  useVisionSnapshot,
  VisionView,
  type Baseline,
  type DriftSummary,
  type Side,
  type SideCalibrationHandle,
  type SideCalibrationState,
  type SideSummary,
  type StretchHandle,
  type StretchRunnerState,
  type VisionStretchId,
} from '@/vision/engine'
import { createFrameStats, type HiddenRun } from '@/vision/frame-stats'
import type { Landmark, PostureMetrics } from '@/vision/metrics'
import voiceLines from '@/voice/voice-lines.json'
import { currentPipWindow } from '@/workmode/pip'
import { isPipSupported, popOutVision } from '@/workmode/vision-pip'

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
  side: SideCalibrationState | null
  stretch: StretchRunnerState | null
  hidden: HiddenRun | null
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
  side: null,
  stretch: null,
  hidden: null,
}

function formatDuration(ms: number) {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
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

const now = () => new Date().toLocaleTimeString()

export default function VisionDebugPage() {
  const vision = useVisionEngine()
  const { engine } = vision
  const running = vision.status === 'running'

  // Refs: read from per-frame callbacks, never stale.
  const baselineRef = useRef<Baseline | null>(null)
  const stretchRef = useRef<StretchHandle | null>(null)
  const sideRef = useRef<SideCalibrationHandle | null>(null)
  const recordingRef = useRef<Recording | null>(null)
  const speakRef = useRef(true)
  const statsRef = useRef(createFrameStats())
  const pipOpenRef = useRef(false)
  /** PiP state when the current hidden run started, and whether it changed during the run. */
  const pipAtHideRef = useRef(false)
  const pipChangedWhileHiddenRef = useRef(false)

  const [error, setError] = useState<string | null>(null)
  const [baseline, setBaseline] = useState<Baseline | null>(null)
  const [drift, setDrift] = useState<DriftSummary | null>(null)
  const [events, setEvents] = useState<{ at: string; text: string }[]>([])
  const [fixtureLabel, setFixtureLabel] = useState('upright')
  const [stretchId, setStretchId] = useState<VisionStretchId>('neck_tilt')
  const [stretchSide, setStretchSide] = useState<Side>('left')
  const [stretchOn, setStretchOn] = useState(false)
  const [sideOn, setSideOn] = useState(false)
  const [sideSummary, setSideSummary] = useState<SideSummary | null>(null)
  const [stretchEvents, setStretchEvents] = useState<{ at: string; text: string }[]>([])
  const [speak, setSpeak] = useState(true)
  const [pipOpen, setPipOpen] = useState(false)
  const [runs, setRuns] = useState<BackgroundRun[]>([])

  useEffect(() => () => currentPipWindow()?.close(), [])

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
        setRuns((prev) => [{ ...run, pip, endedAt: now() }, ...prev].slice(0, VISION.debug.maxEventLog))
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Every frame (no React state here): background stats and fixture recording.
  useVisionFrames(engine, (f) => {
    statsRef.current.frame(f.timestampMs)
    const rec = recordingRef.current
    if (!rec) return
    rec.aspect = f.aspect
    rec.frames.push({ t: Math.round(f.timestampMs - rec.startedAt), landmarks: f.landmarks })
    if (f.timestampMs - rec.startedAt >= VISION.debug.fixtureRecordMs) {
      recordingRef.current = null
      downloadJson(`${rec.label || 'fixture'}.json`, {
        label: rec.label,
        aspect: rec.aspect,
        recordedAt: new Date().toISOString(),
        frames: rec.frames,
      })
    }
  })

  // ~10×/s readouts.
  const snapshot = useVisionSnapshot(engine, (f): Readout => {
    const work = engine.active.workMode?.state
    const cal = engine.active.calibration?.state
    return {
      fps: f.fps,
      detected: !!f.landmarks,
      raw: f.metrics,
      smoothed: f.smoothed,
      reasons: work?.reasons ?? [],
      slouching: work?.slouching ?? false,
      badForMs: work?.badForMs ?? 0,
      // Front calibration banner only; the side scan has its own.
      capture:
        cal && !sideRef.current && (cal.phase === 'upright' || cal.phase === 'natural')
          ? { phase: cal.phase, remainingMs: cal.remainingMs }
          : null,
      recordingMs: recordingRef.current ? f.timestampMs - recordingRef.current.startedAt : null,
      side: sideRef.current?.state ?? null,
      // The handle keeps its last state after it finishes, so "DONE" stays visible.
      stretch: stretchRef.current?.state ?? null,
      hidden: statsRef.current.current(f.timestampMs),
    }
  })
  const readout = running && snapshot ? snapshot : EMPTY_READOUT

  useVisionEvents(engine, (e) => {
    const at = now()
    if (e.type === 'slouch_start' || e.type === 'slouch_end') {
      setEvents((prev) => [{ at, text: e.type }, ...prev].slice(0, VISION.debug.maxEventLog))
      return
    }
    let text: string = e.type
    if (e.type === 'correction') {
      const line = (voiceLines as Record<string, string>)[e.correctionId] ?? ''
      if (speakRef.current && line) playLine(e.correctionId, line)
      text = `correction ${e.correctionId}: "${line}"`
    } else if (e.type === 'rep') {
      text = `rep ${e.count}`
    }
    setStretchEvents((prev) => [{ at, text }, ...prev].slice(0, VISION.debug.maxEventLog))
  })

  function applyBaseline(b: Baseline | null) {
    baselineRef.current = b
    setBaseline(b)
    // The slouch detector is work mode. Full frame rate here so the readouts stay smooth.
    if (b) engine.startWorkMode(b, { maxFps: VISION.maxFps })
    else engine.active.workMode?.stop()
  }

  function calibrate() {
    setError(null)
    setDrift(null)
    applyBaseline(null)
    const cal = engine.calibrate()
    cal.onBaseline(applyBaseline)
    void cal.result.then((outcome) => {
      if (outcome.status === 'done') setDrift(outcome.drift)
      else if (outcome.status === 'failed')
        setError(
          `Calibration failed: only ${outcome.samples} usable frames while sitting ${outcome.phase}. Make sure ears and shoulders are visible.`,
        )
    })
  }

  function startStretch() {
    const handle = engine.runStretch({
      stretchId,
      side: stretchSide,
      holdMs: VISION.debug.stretchHoldMs,
      targetReps: VISION.debug.stretchTargetReps,
      // Without a calibration, the runner captures rest from the first frames: sit neutral when you press Start.
      baseline: baselineRef.current,
    })
    stretchRef.current = handle
    setStretchOn(true)
    setStretchEvents([])
    void handle.result.then((r) => {
      if (r.status !== 'done') return
      const pct = Math.round(r.inPositionFraction * 100)
      setStretchEvents((prev) => [
        { at: now(), text: `result: done in ${(r.durationMs / 1000).toFixed(1)}s, ${pct}% of the time in position` },
        ...prev,
      ])
    })
  }

  function stopStretch() {
    stretchRef.current?.cancel()
    stretchRef.current = null
    window.speechSynthesis?.cancel()
    setStretchOn(false)
  }

  async function popOut() {
    try {
      await popOutVision(engine, {
        onClose: () => {
          pipOpenRef.current = false
          if (document.hidden) pipChangedWhileHiddenRef.current = true
          setPipOpen(false)
        },
      })
      pipOpenRef.current = true
      if (document.hidden) pipChangedWhileHiddenRef.current = true
      setPipOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  function startSideScan() {
    setError(null)
    setSideSummary(null)
    const handle = engine.calibrateSide()
    sideRef.current = handle
    setSideOn(true)
    void handle.result.then((outcome) => {
      if (outcome.status === 'done') setSideSummary(outcome.summary)
      else if (outcome.status === 'failed')
        setError(
          `Side scan failed: only ${outcome.samples} usable side-on frames while sitting ${outcome.phase}. Turn further sideways and keep your near ear and shoulder in view.`,
        )
    })
  }

  function stopSideScan() {
    sideRef.current?.cancel()
    sideRef.current = null
    setSideOn(false)
  }

  function stop() {
    currentPipWindow()?.close()
    recordingRef.current = null
    stopStretch()
    stopSideScan()
    vision.stop() // cancels calibration and work mode too
    applyBaseline(null)
  }

  function record() {
    recordingRef.current = {
      label: fixtureLabel.trim().replace(/[^\w-]+/g, '_'),
      startedAt: performance.now(),
      aspect: 0,
      frames: [],
    }
  }

  const sideState = sideOn ? readout.side : null
  const sideScanning = !!sideState && sideState.phase !== 'done' && sideState.phase !== 'failed'
  const busy = !!readout.capture || readout.recordingMs !== null || sideScanning
  const sustainPct = Math.min(100, (readout.badForMs / VISION.slouch.sustainMs) * 100)
  const stretchState = stretchOn ? readout.stretch : null
  const shownError = error ?? vision.error?.message ?? null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 text-foreground">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Vision debug</h1>
        <span className="font-mono text-xs text-muted-foreground">
          {vision.status}
          {vision.delegate && ` · ${vision.delegate}`}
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
            <Button onClick={vision.start} loading={vision.status === 'starting'}>
              Start camera
            </Button>
          )}
        </div>
      </header>

      {shownError && <p className="rounded-md border border-red-500/50 p-2 text-sm text-red-500">{shownError}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="relative">
          {pipOpen && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Camera is in the Picture-in-Picture window. Close it to bring the video back.
            </p>
          )}
          {/* The engine's own video + skeleton element. popOutVision() moves it into PiP and back. */}
          <VisionView engine={engine} className="min-h-48 overflow-hidden rounded-lg bg-black" />
          {!pipOpen && running && (
            <div className="absolute top-2 left-2 rounded bg-black/60 px-2 py-0.5 font-mono text-xs text-white">
              {readout.fps.toFixed(0)} fps
              {baseline && (readout.slouching ? ' · SLOUCHING' : ' · ok')}
              {readout.hidden && ` · tab hidden ${formatDuration(readout.hidden.durationMs)}`}
            </div>
          )}
          {!pipOpen && readout.capture && (
            <div className="absolute inset-x-0 top-0 rounded-t-lg bg-black/60 p-3 text-center text-white">
              <div className="text-lg font-semibold">
                {readout.capture.phase === 'upright' ? 'Sit up straight' : 'Now sit naturally and work'}
              </div>
              <div className="font-mono text-sm">{Math.max(0, readout.capture.remainingMs / 1000).toFixed(1)}s</div>
            </div>
          )}
          {!pipOpen && sideScanning && sideState && (
            <div className="absolute inset-x-0 top-0 rounded-t-lg bg-black/60 p-3 text-center text-white">
              <div className="text-lg font-semibold">
                {sideState.phase === 'waiting'
                  ? 'Turn your chair sideways to the camera'
                  : sideState.phase === 'upright'
                    ? 'Sit up straight'
                    : 'Look at your screen like you normally would'}
              </div>
              <div className="font-mono text-sm">
                {sideState.phase === 'waiting'
                  ? sideState.sideways
                    ? 'Sideways ✓ hold still…'
                    : 'Not sideways yet'
                  : `${Math.max(0, sideState.remainingMs / 1000).toFixed(1)}s${sideState.sideways ? '' : ' · turn back sideways'}`}
              </div>
              <div className="text-xs opacity-80">Tip: tilt your screen roughly upright.</div>
            </div>
          )}
          {!pipOpen && readout.recordingMs !== null && (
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
              <h2 className="text-sm font-semibold">Side scan</h2>
              {sideScanning ? (
                <Button size="sm" variant="outline" className="ml-auto" onClick={stopSideScan}>
                  Cancel
                </Button>
              ) : (
                <Button size="sm" className="ml-auto" onClick={startSideScan} disabled={!running || busy}>
                  {sideSummary ? 'Rescan' : 'Side scan'}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Turn sideways, then {(VISION.side.timing.uprightMs / 1000).toFixed(0)}s upright,{' '}
              {(VISION.side.timing.naturalMs / 1000).toFixed(0)}s natural. Judged on the change, not the absolute angle.
            </p>
            {sideState?.current ? (
              <p className="font-mono text-xs">
                {sideState.current.sideways ? 'sideways ✓' : 'not sideways'} · near {sideState.current.nearSide} · spread{' '}
                {sideState.current.spread.toFixed(2)} / {VISION.side.maxShoulderSpread} · CVA {sideState.current.cva.toFixed(1)}° ·
                pitch {sideState.current.headPitch.toFixed(1)}°
              </p>
            ) : (
              sideOn && <p className="font-mono text-xs text-muted-foreground">near ear/shoulder not visible</p>
            )}
            {sideSummary && (
              <pre className="max-h-40 overflow-auto rounded bg-muted p-2 text-[11px]">
                {JSON.stringify(sideSummary, (_k, v: unknown) => (typeof v === 'number' ? Number(v.toFixed(2)) : v), 2)}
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
                  {e.at} {e.text}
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
                disabled={stretchOn}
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
                  disabled={stretchOn}
                >
                  <option value="left">left</option>
                  <option value="right">right</option>
                </select>
              )}
              {stretchOn ? (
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
              </>
            )}
            {stretchOn && (
              <ul className="max-h-32 overflow-auto font-mono text-xs">
                {stretchEvents.map((e, i) => (
                  <li key={i}>
                    {e.at} {e.text}
                  </li>
                ))}
              </ul>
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
