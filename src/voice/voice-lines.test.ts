import { describe, expect, it } from 'vitest'
import { ALL_CORRECTION_IDS } from '@/vision/stretches'
import manifest from '../../public/audio/manifest.json'
import voiceLines from './voice-lines.json'

const ids = Object.keys(voiceLines)

describe('voice lines', () => {
  it('has a generated clip for every line (npm run voice:generate writes the manifest with the mp3)', () => {
    for (const id of ids) expect(Object.keys(manifest), `public/audio/${id}.mp3`).toContain(id)
  })

  it('has a line for every correction vision can emit (CLAUDE.md A↔B convention)', () => {
    for (const id of ALL_CORRECTION_IDS) expect(ids, id).toContain(id)
  })

  it('has the lines work mode plays', () => {
    for (const id of ['nudge.slouch', 'nudge.slouch_again', 'break.reminder']) expect(ids).toContain(id)
  })
})
