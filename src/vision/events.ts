/**
 * The A↔B contract: vision (Stephanie) → voice/UI (Tyler).
 * Change only by agreement.
 *
 * Slouch semantics: `slouch_start` fires once a slouch has been sustained
 * (VISION.slouch.sustainMs) and means "play a nudge". While the user stays
 * slouched it fires again after each cooldown (VISION.slouch.cooldownMs).
 * `slouch_end` fires once when they've recovered.
 */
export type VisionEvent =
  | { type: 'in_position' | 'out_of_position'; stretchId: string; side?: 'left' | 'right' }
  | { type: 'correction'; stretchId: string; correctionId: string } // correctionId = voice line ID
  | { type: 'rep'; stretchId: string; count: number }
  | { type: 'slouch_start' | 'slouch_end' }

export type VisionEventListener = (event: VisionEvent) => void
