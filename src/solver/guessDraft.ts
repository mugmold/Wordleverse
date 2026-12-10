import { TILE, WORD_LENGTH } from '../shared/wordle'
import type { RowPattern, Tile } from '../shared/wordle'

export type GuessDraft = {
  id: number
  letters: readonly string[]
  feedback: RowPattern
  editing: boolean
}

export type GuessIssue = {
  rowId: number
  message: string
} & (
  | { target: 'tile'; column: number }
  | { target: 'remove' }
)

export function newGuessDraft(id: number): GuessDraft {
  return {
    id,
    letters: Array<string>(WORD_LENGTH).fill(''),
    feedback: Array<Tile>(WORD_LENGTH).fill(TILE.gray),
    editing: false,
  }
}

export function guessTileId(guessId: number, column: number) {
  return `guess-${guessId}-tile-${column}`
}

export function focusGuessTile(guessId: number, column = 0) {
  document.getElementById(guessTileId(guessId, column))?.focus()
}

export function guessWord({ letters }: GuessDraft) {
  // keep empty columns in the packed row sent to WebAssembly
  return letters.map((letter) => letter || '\0').join('').toLowerCase()
}
