import { TILE, WORD_LENGTH } from '../shared/wordle'
import type { RowPattern, Tile } from '../shared/wordle'

export type GuessDraft = {
  id: number
  letters: readonly string[]
  feedback: RowPattern
}

export function newGuessDraft(id: number): GuessDraft {
  return {
    id,
    letters: Array<string>(WORD_LENGTH).fill(''),
    feedback: Array<Tile>(WORD_LENGTH).fill(TILE.gray),
  }
}

export function guessTileId(guessId: number, column: number) {
  return `guess-${guessId}-tile-${column}`
}

export function focusGuessTile(guessId: number, column = 0) {
  document.getElementById(guessTileId(guessId, column))?.focus()
}
