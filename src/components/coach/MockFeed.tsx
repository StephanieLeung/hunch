import { Cat, type CatPose } from './Cat'
import type { Side } from './types'

/**
 * Stand-in for the camera feed in /ui: the cat with its tracked joints on a
 * dark stage. Never a real image.
 *
 * Like a real camera frame it's drawn UNMIRRORED (the user's left on the
 * image's right), so put it inside a mirrored CameraStage and the user's
 * left lands on the screen's left, exactly as the real video will.
 */
export function MockFeed({ pose = 'tall', side }: { pose?: CatPose; side?: Side }) {
  const rawSide: Side | undefined = side === 'left' ? 'right' : side === 'right' ? 'left' : undefined
  return (
    <div className="overflow-hidden bg-navy-deep">
      <Cat
        pose={pose}
        side={rawSide}
        showLandmarks
        className="absolute bottom-0 left-1/2 aspect-square h-[82%] w-auto -translate-x-1/2"
      />
    </div>
  )
}
