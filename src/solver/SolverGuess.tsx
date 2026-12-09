import { useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { TILE, TILE_STYLE, WORD_LENGTH, normalizeWordInput } from '../shared/wordle'
import { focusGuessTile, guessTileId } from './guessDraft'
import type { GuessDraft } from './guessDraft'

type SolverGuessProps = {
  guess: GuessDraft
  number: number
  invalid: boolean
  onChange: (guess: GuessDraft) => void
  onFirstTileReady: (tile: HTMLElement) => void
  onRemove?: () => void
}

const nextColor = { [TILE.gray]: TILE.yellow, [TILE.yellow]: TILE.green, [TILE.green]: TILE.gray }

export function SolverGuess({ guess, number, invalid, onChange, onFirstTileReady, onRemove }: SolverGuessProps) {
  const [editing, setEditing] = useState(false)
  const focusOnSwitch = useRef(false)
  const complete = guess.letters.every(Boolean)
  const typing = !complete || editing
  const errorId = `guess-${guess.id}-error`

  function registerTile(tile: HTMLElement | null, column: number) {
    if (!tile || column !== 0) return
    onFirstTileReady(tile)
    if (focusOnSwitch.current) {
      focusOnSwitch.current = false
      tile.focus()
    }
  }

  function changeLetters(letters: string[], nextColumn?: number) {
    onChange({ ...guess, letters })
    if (!editing && letters.every(Boolean)) {
      focusOnSwitch.current = true
    } else if (nextColumn !== undefined) {
      focusGuessTile(guess.id, Math.min(nextColumn, WORD_LENGTH - 1))
    }
  }

  function changeLetter(column: number, value: string) {
    const letter = normalizeWordInput(value)[0] ?? ''
    if (value && !letter) return
    if (letter === guess.letters[column]) return

    const letters = [...guess.letters]
    letters[column] = letter
    changeLetters(letters, letter ? column + 1 : undefined)
  }

  function pasteLetters(event: ClipboardEvent<HTMLInputElement>, column: number) {
    event.preventDefault()
    const text = normalizeWordInput(event.clipboardData.getData('text'))
    if (!text) return

    const start = text.length === WORD_LENGTH ? 0 : column
    const letters = [...guess.letters]
    for (const [offset, letter] of [...text].entries()) {
      if (start + offset < WORD_LENGTH) letters[start + offset] = letter
    }
    changeLetters(letters, start + text.length)
  }

  function handleTileKeys(event: KeyboardEvent<HTMLElement>, column: number) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const direction = event.key === 'ArrowLeft' ? -1 : 1
      focusGuessTile(guess.id, Math.max(0, Math.min(WORD_LENGTH - 1, column + direction)))
      return
    }

    if (typing && event.key === 'Backspace' && !guess.letters[column] && column > 0) {
      event.preventDefault()
      const letters = [...guess.letters]
      letters[column - 1] = ''
      changeLetters(letters, column - 1)
    }
  }

  return (
    <fieldset className="solver-attempt" aria-describedby={invalid ? errorId : undefined}>
      <legend className="sr-only">Guess {number}</legend>
      <div className="solver-row-heading">
        <span className="solver-row-label" aria-hidden="true">Guess {number}</span>
        <div className="solver-row-tools">
          {complete && (
            <button
              className="text-button solver-row-action"
              type="button"
              aria-label={editing ? `Set colors for guess ${number}` : `Edit letters for guess ${number}`}
              onClick={() => {
                focusOnSwitch.current = true
                setEditing(!editing)
              }}
            >
              {editing ? 'Set colors' : 'Edit letters'}
            </button>
          )}
          {onRemove && (
            <button
              className="text-button solver-row-action"
              type="button"
              aria-label={`Remove guess ${number}`}
              onClick={onRemove}
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <div className="tile-row solver-feedback" role="group" aria-label={typing ? `Letters for guess ${number}` : `Colors for guess ${number}`}>
        {guess.letters.map((letter, column) => {
          const color = guess.feedback[column]
          const { label, tone } = TILE_STYLE[color]
          const id = guessTileId(guess.id, column)
          if (typing) {
            return (
              <input
                key={column}
                id={id}
                className="tile solver-letter"
                data-tone={tone}
                data-letter={letter || undefined}
                aria-label={`Guess ${number}, letter ${column + 1}`}
                aria-invalid={(invalid && !letter) || undefined}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={1}
                value={letter}
                ref={(tile) => registerTile(tile, column)}
                onFocus={(event) => event.currentTarget.select()}
                onClick={(event) => event.currentTarget.select()}
                onChange={(event) => changeLetter(column, event.currentTarget.value)}
                onPaste={(event) => pasteLetters(event, column)}
                onKeyDown={(event) => handleTileKeys(event, column)}
              />
            )
          }

          return (
            <button
              key={column}
              id={id}
              className="tile"
              type="button"
              data-tone={tone}
              data-letter={letter}
              aria-label={`Guess ${number}, tile ${column + 1}, ${letter}, ${label}`}
              ref={(tile) => registerTile(tile, column)}
              onKeyDown={(event) => handleTileKeys(event, column)}
              onClick={() => onChange({
                ...guess,
                feedback: guess.feedback.map((tile, index) => index === column ? nextColor[tile] : tile),
              })}
            >
              {letter}
            </button>
          )
        })}
      </div>
      {invalid && <p className="error" id={errorId} role="alert">Enter a five-letter guess.</p>}
    </fieldset>
  )
}
