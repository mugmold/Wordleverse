import { TILE } from '../shared/wordle'
import type { Canvas } from './canvas'

const squares = { [TILE.gray]: '⬛', [TILE.yellow]: '🟨', [TILE.green]: '🟩' }

export function formatWordoodleShare(
  answer: string,
  canvas: Canvas,
  guesses: readonly string[],
  url: string,
) {
  const rows = guesses.map((guess, index) => {
    const pattern = canvas[index].map((tile) => squares[tile]).join('')
    return `${pattern}  ${guess.toUpperCase()}`
  })
  return [
    'Wordoodle',
    `Answer · ${answer.toUpperCase()}`,
    '',
    ...rows,
    '',
    'Made with Wordleverse',
    url,
  ].join('\n')
}
