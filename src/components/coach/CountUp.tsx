import { useLayoutEffect, useState } from 'react'

export interface CountUpProps {
  /** Text to show, e.g. "3 of 4" or "82%". Only its leading whole number counts up. */
  value: string
  duration?: number
  /** Wait this long before counting, so the count starts when its element has risen into view. */
  delay?: number
}

/**
 * Counts the leading number of `value` up from zero once, then holds on the final text.
 * Under reduced motion the final text shows straight away. The layout effect means the
 * first paint is already the count's start, never a flash of the final number.
 */
export function CountUp({ value, duration = 700, delay = 0 }: CountUpProps) {
  const match = value.match(/^(\d+)(.*)$/)
  const target = match ? Number(match[1]) : null
  const rest = match ? match[2] : ''
  const [shown, setShown] = useState<number | null>(target)

  useLayoutEffect(() => {
    if (target === null) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(target)
      return
    }
    setShown(0)
    const start = performance.now() + delay
    let frame = 0
    const tick = (now: number) => {
      if (now < start) {
        frame = requestAnimationFrame(tick)
        return
      }
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(target * eased))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration, delay])

  if (target === null) return <>{value}</>
  return (
    <>
      {shown ?? target}
      {rest}
    </>
  )
}
