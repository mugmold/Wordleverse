import type { Ref } from 'react'
import { ROW_COUNT, TILE, TILE_STYLE, WORD_LENGTH } from '../shared/wordle'
import { describeFeedback } from './feedback'
import type { PlayRound } from './playState'

type PlayBoardProps = {
  round: PlayRound | undefined
  draft: string
  finished: boolean
  ref: Ref<HTMLOListElement>
}

export function PlayBoard({ round, draft, finished, ref }: PlayBoardProps) {
  return (
    <ol className="play-board" role="list" aria-label="Your guesses" tabIndex={-1} ref={ref}>
      {Array.from({ length: ROW_COUNT }, (_, row) => {
        const guess = round?.guesses[row]
        const active = Boolean(round && !finished && row === round.guesses.length)
        const letters = guess?.word.toUpperCase() ?? (active ? draft : '')
        const label = guess ? describeFeedback(guess) : active ? `${draft || 'Empty'}, current guess` : 'Empty'

        return (
          <li className="tile-row play-board-row" key={row} aria-label={`Guess ${row + 1}, ${label}`} data-active={active}>
            {Array.from({ length: WORD_LENGTH }, (_, column) => (
              <span
                key={column}
                className="tile play-tile"
                data-tone={TILE_STYLE[guess?.feedback[column] ?? TILE.gray].tone}
                data-letter={letters[column]}
                aria-hidden="true"
              >
                {letters[column]}
              </span>
            ))}
          </li>
        )
      })}
    </ol>
  )
}
