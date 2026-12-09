import { TILE } from '../shared/wordle'
import type { Tile } from '../shared/wordle'
import type { PlayedGuess } from './playState'

export const feedbackLabels = {
  [TILE.gray]: 'absent',
  [TILE.yellow]: 'elsewhere',
  [TILE.green]: 'in place',
}

export function describeFeedback({ word, feedback }: PlayedGuess) {
  return Array.from(word.toUpperCase(), (letter, column) =>
    `${letter} ${feedbackLabels[feedback[column]]}`,
  ).join(', ')
}

export function keyboardColors(guesses: readonly PlayedGuess[]) {
  const colors: Partial<Record<string, Tile>> = {}
  for (const { word, feedback } of guesses) {
    for (const [column, letter] of [...word.toUpperCase()].entries()) {
      const color = feedback[column]
      const previous = colors[letter]
      if (previous === undefined || color > previous) colors[letter] = color
    }
  }
  return colors
}
