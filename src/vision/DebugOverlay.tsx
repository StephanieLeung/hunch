/**
 * Debug overlay: skeleton drawing + live metric readouts.
 *
 * `drawSkeleton` is imperative (called from the detection loop, not React
 * render) so 30 fps drawing doesn't re-render the page.
 */

import { VISION, type SlouchMetricKey } from './config'
import { isVisible, LM, METRIC_KEYS, type Landmark, type PostureMetrics } from './metrics'
import { deviations, type Baseline } from './slouch'

const CONNECTIONS: [number, number][] = [
  [LM.leftEar, LM.leftEye],
  [LM.leftEye, LM.nose],
  [LM.nose, LM.rightEye],
  [LM.rightEye, LM.rightEar],
  [LM.leftShoulder, LM.rightShoulder],
  [LM.leftShoulder, LM.leftElbow],
  [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow],
  [LM.rightElbow, LM.rightWrist],
]

const POINTS = Object.values(LM)

/** Draws onto a canvas whose pixel size matches the video. Landmarks are unmirrored. */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly Landmark[] | null,
  opts: { color?: string } = {},
): void {
  const { width: w, height: h } = ctx.canvas
  ctx.clearRect(0, 0, w, h)
  if (!landmarks) return
  const color = opts.color ?? '#22d3ee'
  const faded = 'rgba(148,163,184,0.4)'

  ctx.lineWidth = Math.max(2, w / 200)
  ctx.lineCap = 'round'
  for (const [a, b] of CONNECTIONS) {
    const la = landmarks[a]
    const lb = landmarks[b]
    if (!la || !lb) continue
    ctx.strokeStyle = isVisible(la) && isVisible(lb) ? color : faded
    ctx.beginPath()
    ctx.moveTo(la.x * w, la.y * h)
    ctx.lineTo(lb.x * w, lb.y * h)
    ctx.stroke()
  }

  // Ear midpoint → shoulder midpoint: the neckRatio line.
  const le = landmarks[LM.leftEar]
  const re = landmarks[LM.rightEar]
  const ls = landmarks[LM.leftShoulder]
  const rs = landmarks[LM.rightShoulder]
  if (isVisible(le) && isVisible(re) && isVisible(ls) && isVisible(rs)) {
    ctx.strokeStyle = '#f59e0b'
    ctx.setLineDash([6, 6])
    ctx.beginPath()
    ctx.moveTo(((le.x + re.x) / 2) * w, ((le.y + re.y) / 2) * h)
    ctx.lineTo(((ls.x + rs.x) / 2) * w, ((ls.y + rs.y) / 2) * h)
    ctx.stroke()
    ctx.setLineDash([])
  }

  for (const i of POINTS) {
    const l = landmarks[i]
    if (!l) continue
    ctx.fillStyle = isVisible(l) ? '#ffffff' : faded
    ctx.beginPath()
    ctx.arc(l.x * w, l.y * h, Math.max(3, w / 160), 0, Math.PI * 2)
    ctx.fill()
  }
}

const fmt = (n: number | undefined, digits = 3) =>
  n === undefined || Number.isNaN(n) ? '—' : n.toFixed(digits)

function deviationLabel(k: SlouchMetricKey, d: number) {
  return k === 'neckRatio' || k === 'headSizeRatio' ? `${(d * 100).toFixed(1)}%` : `${d.toFixed(1)}°`
}

export interface MetricReadoutProps {
  raw: PostureMetrics | null
  smoothed: PostureMetrics | null
  baseline: Baseline | null
  reasons?: readonly SlouchMetricKey[]
}

export function MetricReadout({ raw, smoothed, baseline, reasons = [] }: MetricReadoutProps) {
  const dev = smoothed && baseline ? deviations(smoothed, baseline) : null
  return (
    <table className="w-full font-mono text-xs tabular-nums">
      <thead className="text-muted-foreground">
        <tr>
          <th className="text-left font-normal">metric</th>
          <th className="text-right font-normal">raw</th>
          <th className="text-right font-normal">ema</th>
          <th className="text-right font-normal">base</th>
          <th className="text-right font-normal">dev</th>
          <th className="text-right font-normal">thr</th>
        </tr>
      </thead>
      <tbody>
        {METRIC_KEYS.map((k) => {
          const cfg = VISION.slouch.metrics[k]
          const cls = reasons.includes(k)
            ? 'text-red-500'
            : cfg.enabled
              ? ''
              : 'text-muted-foreground line-through'
          return (
            <tr key={k} className={cls}>
              <td>{k}</td>
              <td className="text-right">{fmt(raw?.[k])}</td>
              <td className="text-right">{fmt(smoothed?.[k])}</td>
              <td className="text-right">{fmt(baseline?.[k])}</td>
              <td className="text-right">{dev ? deviationLabel(k, dev[k]) : '—'}</td>
              <td className="text-right">{deviationLabel(k, cfg.threshold)}</td>
            </tr>
          )
        })}
        <tr className="text-muted-foreground">
          <td>shoulderWidth</td>
          <td className="text-right">{fmt(raw?.shoulderWidth)}</td>
          <td className="text-right">{fmt(smoothed?.shoulderWidth)}</td>
          <td className="text-right">{fmt(baseline?.shoulderWidth)}</td>
          <td />
          <td />
        </tr>
      </tbody>
    </table>
  )
}
