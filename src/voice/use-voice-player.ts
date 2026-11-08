/** React binding for the voice player: one player per component, silenced on unmount. No DeepSpace imports. */

import { useEffect, useState } from 'react'
import { createVoicePlayer, type VoicePlayer, type VoicePlayerOptions } from './player'

/** `options` are read once, on first render. */
export function useVoicePlayer(options: VoicePlayerOptions): VoicePlayer {
  const [player] = useState(() => createVoicePlayer(options))
  useEffect(() => () => player.stop(), [player])
  return player
}
