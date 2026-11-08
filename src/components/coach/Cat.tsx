/**
 * The coach: a round butter-yellow cat that mirrors posture and models every
 * stretch. One parametric drawing; every pose is a set of joint positions,
 * so pose changes ease between each other (CSS transitions on transform, d,
 * cx and cy) and snap under reduced motion.
 *
 * The cat faces the user like a mirror: "your left" is drawn on the
 * screen's left, which also matches the mirrored camera view.
 *
 * Pure SVG, no portals or context: safe inside the Picture-in-Picture widget.
 */

import { useId, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import type { Side, StretchId } from './types'

export type CatPose = 'tall' | 'slouch' | 'rest' | 'away' | StretchId | 'shrug_up'

type Pt = readonly [number, number]

interface PoseSpec {
  head: { x: number; y: number; rotate: number; scale: number }
  /** Body lean in degrees around the base; + leans the top to the right. */
  lean: number
  /** Vertical squash of the body around its base (1 = none). */
  squash: number
  /** Screen-left arm, then screen-right arm: shoulder, elbow (control), paw. */
  arms: [readonly [Pt, Pt, Pt], readonly [Pt, Pt, Pt]]
  ears: 'up' | 'droop'
  eyes: 'open' | 'sleepy' | 'happy' | 'closed'
  mouth: 'smile' | 'flat'
}

const BASE: Pt = [120, 228]
const NECK: Pt = [120, 128]

const REST_ARMS: PoseSpec['arms'] = [
  [[100, 146], [90, 166], [102, 184]],
  [[140, 146], [150, 166], [138, 184]],
]

const TALL: PoseSpec = {
  head: { x: 0, y: 0, rotate: 0, scale: 1 },
  lean: 0,
  squash: 1,
  arms: REST_ARMS,
  ears: 'up',
  eyes: 'open',
  mouth: 'smile',
}

/** Shoulders up by the ears: the shrug stretch's pose and the "up" half of a rep. */
const SHRUG_UP: PoseSpec = {
  ...TALL,
  head: { x: 0, y: 10, rotate: 0, scale: 1 },
  arms: [
    [[97, 132], [86, 158], [100, 176]],
    [[143, 132], [154, 158], [140, 176]],
  ],
  eyes: 'happy',
}

/** Poses drawn for the user's LEFT side; right is the mirror image. */
const POSES: Record<CatPose, PoseSpec> = {
  tall: TALL,
  slouch: {
    ...TALL,
    head: { x: 0, y: 18, rotate: 0, scale: 1.1 },
    squash: 0.93,
    ears: 'droop',
    eyes: 'sleepy',
    mouth: 'flat',
  },
  rest: { ...TALL, eyes: 'closed' },
  away: { ...TALL, head: { x: 0, y: 4, rotate: -6, scale: 1 }, eyes: 'closed', mouth: 'flat' },
  neck_tilt: { ...TALL, head: { x: -6, y: 4, rotate: -24, scale: 1 }, eyes: 'closed' },
  side_reach: {
    ...TALL,
    lean: 9,
    head: { x: 4, y: 2, rotate: 10, scale: 1 },
    arms: [
      [[98, 142], [62, 70], [128, 22]],
      REST_ARMS[1],
    ],
    eyes: 'happy',
  },
  chest_opener: {
    ...TALL,
    arms: [
      [[98, 142], [40, 100], [92, 70]],
      [[142, 142], [200, 100], [148, 70]],
    ],
    eyes: 'happy',
  },
  cross_body: {
    ...TALL,
    arms: [
      [[98, 142], [126, 160], [172, 146]],
      [[142, 142], [160, 186], [132, 162]],
    ],
    eyes: 'happy',
  },
  shoulder_shrug: SHRUG_UP,
  /** Looking over the (screen-)left shoulder, body square. */
  neck_rotation: { ...TALL, head: { x: -16, y: 2, rotate: -8, scale: 0.94 } },
  /** Paws pressed together at the chest, elbows out. */
  wrist_prayer: {
    ...TALL,
    arms: [
      [[98, 142], [74, 170], [118, 156]],
      [[142, 142], [166, 170], [122, 156]],
    ],
    eyes: 'closed',
  },
  /** Paws clasped out in front, back rounded, head dropped. */
  upper_back_round: {
    ...TALL,
    head: { x: 0, y: 12, rotate: 0, scale: 1 },
    squash: 0.95,
    arms: [
      [[98, 142], [104, 168], [116, 152]],
      [[142, 142], [136, 168], [124, 152]],
    ],
    eyes: 'closed',
  },
  /**
   * Left elbow up high beside the head (the curve peaks above it), paw dropping behind the head;
   * the other arm reaches over to hold the elbow. A quadratic's peak sits halfway to its control
   * point, hence the control point well above the frame top.
   */
  triceps_overhead: {
    ...TALL,
    head: { x: 4, y: 2, rotate: 6, scale: 1 },
    arms: [
      [[98, 142], [36, -60], [110, 84]],
      [[142, 142], [168, 24], [78, 34]],
    ],
    eyes: 'happy',
  },
  shrug_up: SHRUG_UP,
}

const mirrorPt = ([x, y]: Pt): Pt => [240 - x, y]

function resolvePose(pose: CatPose, side: Side): PoseSpec {
  const p = POSES[pose]
  if (side === 'left') return p
  return {
    ...p,
    lean: -p.lean,
    head: { ...p.head, x: -p.head.x, rotate: -p.head.rotate },
    arms: [
      p.arms[1].map(mirrorPt) as unknown as PoseSpec['arms'][0],
      p.arms[0].map(mirrorPt) as unknown as PoseSpec['arms'][1],
    ],
  }
}

/** Where the neck ends up after the body leans and squashes. */
function neckOffset(spec: PoseSpec): Pt {
  const h = BASE[1] - NECK[1]
  const rad = (spec.lean * Math.PI) / 180
  return [Math.sin(rad) * h, h - Math.cos(rad) * h * spec.squash]
}

/** Apply the body transform (lean + squash about the base) to a point. */
function bodyPoint(spec: PoseSpec, [x, y]: Pt): Pt {
  const sy = BASE[1] + (y - BASE[1]) * spec.squash
  const rad = (spec.lean * Math.PI) / 180
  const dx = x - BASE[0]
  const dy = sy - BASE[1]
  return [BASE[0] + dx * Math.cos(rad) - dy * Math.sin(rad), BASE[1] + dx * Math.sin(rad) + dy * Math.cos(rad)]
}

/** Apply the head transform to a point in head space. */
function headPoint(spec: PoseSpec, [x, y]: Pt): Pt {
  const [nx, ny] = neckOffset(spec)
  const { x: hx, y: hy, rotate, scale } = spec.head
  const rad = (rotate * Math.PI) / 180
  const dx = (x - NECK[0]) * scale
  const dy = (y - NECK[1]) * scale
  return [
    NECK[0] + nx + hx + dx * Math.cos(rad) - dy * Math.sin(rad),
    NECK[1] + ny + hy + dx * Math.sin(rad) + dy * Math.cos(rad),
  ]
}

const armPath = ([a, b, c]: readonly [Pt, Pt, Pt]) => `M ${a[0]} ${a[1]} Q ${b[0]} ${b[1]} ${c[0]} ${c[1]}`

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const MOTION = `transform 600ms ${EASE}, d 600ms ${EASE}, cx 600ms ${EASE}, cy 600ms ${EASE}, opacity 300ms ${EASE}`

export interface CatProps {
  pose?: CatPose
  /** For one-sided stretches: the user's side being stretched. */
  side?: Side
  /** Draw tracked joints (ears, shoulders, elbows, paws) as dots. */
  showLandmarks?: boolean
  /** Accessible description. Omit when the cat is decorative. */
  label?: string
  className?: string
  /** Inline sizing/positioning (the work widget sizes it in scaled units). */
  style?: CSSProperties
}

export function Cat({ pose = 'tall', side = 'left', showLandmarks = false, label, className, style }: CatProps) {
  const spec = resolvePose(pose, side)
  const uid = `cat${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [nx, ny] = neckOffset(spec)
  const { x: hx, y: hy, rotate, scale } = spec.head
  const headTransform = `translate(${nx + hx}px, ${ny + hy}px) rotate(${rotate}deg) scale(${scale})`
  const bodyTransform = `rotate(${spec.lean}deg) scale(1, ${spec.squash})`
  const droop = spec.ears === 'droop'

  const joints: Pt[] = showLandmarks
    ? [
        headPoint(spec, [86, 64]),
        headPoint(spec, [154, 64]),
        ...spec.arms.flatMap((arm) => [bodyPoint(spec, arm[0]), bodyPoint(spec, arm[2])]),
      ]
    : []

  return (
    <svg
      viewBox="0 0 240 240"
      className={cn('overflow-visible', className)}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={`${uid}-belly`}>
          <path d="M120 118 C150 118 168 140 172 170 C178 205 165 228 120 228 C75 228 62 205 68 170 C72 140 90 118 120 118 Z" />
        </clipPath>
      </defs>

      {/* Tail */}
      <g className="stroke-navy" fill="none" strokeLinecap="round">
        <path d="M158 222 C204 228 216 192 202 168 C194 154 206 142 216 152" strokeWidth={20} />
        <path d="M158 222 C204 228 216 192 202 168 C194 154 206 142 216 152" strokeWidth={12} className="stroke-butter" />
      </g>

      {/* Body + arms lean and squash together about the base */}
      <g style={{ transform: bodyTransform, transformOrigin: `${BASE[0]}px ${BASE[1]}px`, transition: MOTION }}>
        <path
          d="M120 118 C150 118 168 140 172 170 C178 205 165 228 120 228 C75 228 62 205 68 170 C72 140 90 118 120 118 Z"
          className="fill-butter stroke-navy"
          strokeWidth={5}
        />
        <ellipse cx={120} cy={196} rx={30} ry={34} fill="#FFF8F5" clipPath={`url(#${uid}-belly)`} />
        {spec.arms.map((arm, i) => (
          <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={armPath(arm)} className="stroke-navy" strokeWidth={21} style={{ transition: MOTION }} />
            <path d={armPath(arm)} className="stroke-butter" strokeWidth={14} style={{ transition: MOTION }} />
          </g>
        ))}
      </g>

      {/* Head pivots at the neck */}
      <g style={{ transform: headTransform, transformOrigin: `${NECK[0]}px ${NECK[1]}px`, transition: MOTION }}>
        {/* Ears */}
        {[
          { d: 'M80 74 L74 28 L110 54 Z', inner: 'M84 64 L81 40 L100 54 Z', origin: '92px 66px', turn: -38 },
          { d: 'M160 74 L166 28 L130 54 Z', inner: 'M156 64 L159 40 L140 54 Z', origin: '148px 66px', turn: 38 },
        ].map((ear, i) => (
          <g
            key={i}
            style={{
              transform: `rotate(${droop ? ear.turn : 0}deg)`,
              transformOrigin: ear.origin,
              transition: MOTION,
            }}
          >
            <path d={ear.d} className="fill-butter stroke-navy" strokeWidth={5} strokeLinejoin="round" />
            <path d={ear.inner} className="fill-pink" />
          </g>
        ))}
        <ellipse cx={120} cy={92} rx={54} ry={45} className="fill-butter stroke-navy" strokeWidth={5} />
        {/* Cheeks */}
        <ellipse cx={88} cy={106} rx={9} ry={6} className="fill-pink" opacity={0.8} />
        <ellipse cx={152} cy={106} rx={9} ry={6} className="fill-pink" opacity={0.8} />
        {/* Eyes */}
        <g className="fill-navy stroke-navy" strokeLinecap="round" strokeWidth={4.5}>
          {spec.eyes === 'open' && (
            <>
              <circle cx={101} cy={91} r={6.5} stroke="none" />
              <circle cx={139} cy={91} r={6.5} stroke="none" />
              <circle cx={103} cy={89} r={2} fill="#fff" stroke="none" />
              <circle cx={141} cy={89} r={2} fill="#fff" stroke="none" />
            </>
          )}
          {spec.eyes === 'sleepy' && (
            <>
              <path d="M94 93 Q101 97 108 93" fill="none" />
              <path d="M132 93 Q139 97 146 93" fill="none" />
            </>
          )}
          {spec.eyes === 'happy' && (
            <>
              <path d="M94 94 Q101 85 108 94" fill="none" />
              <path d="M132 94 Q139 85 146 94" fill="none" />
            </>
          )}
          {spec.eyes === 'closed' && (
            <>
              <path d="M94 92 Q101 98 108 92" fill="none" />
              <path d="M132 92 Q139 98 146 92" fill="none" />
            </>
          )}
        </g>
        {/* Nose + mouth */}
        <path d="M115 101 L125 101 L120 107 Z" className="fill-pink stroke-navy" strokeWidth={2.5} strokeLinejoin="round" />
        {spec.mouth === 'smile' ? (
          <path d="M111 110 Q115.5 116 120 110 Q124.5 116 129 110" fill="none" className="stroke-navy" strokeWidth={3.5} strokeLinecap="round" />
        ) : (
          <path d="M113 112 L127 112" fill="none" className="stroke-navy" strokeWidth={3.5} strokeLinecap="round" />
        )}
      </g>

      {/* Tracked joints: the same points the pose model watches on you */}
      {joints.length > 0 && (
        <g>
          {joints.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={5.5} className="fill-teal stroke-navy" strokeWidth={2.5} style={{ transition: MOTION }} />
          ))}
        </g>
      )}
    </svg>
  )
}
