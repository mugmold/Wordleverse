import { useEffect, useRef } from 'react'
import type { ChangeEvent, ClipboardEvent, KeyboardEvent } from 'react'
import { ignoreRepeatedEnter } from '../shared/keyboard'
import { TILE, TILE_STYLE, WORD_LENGTH, normalizeWordInput } from '../shared/wordle'
import { focusGuessTile, guessTileId } from './guessDraft'
import type { GuessDraft, GuessIssue } from './guessDraft'

type SolverGuessProps = {
  guess: GuessDraft
  number: number
  issue?: GuessIssue
  blocking: boolean
  onChange: (guess: GuessDraft) => void
  onEditModeChange: (editing: boolean) => void
  onFirstTileReady: (tile: HTMLElement) => void
  onRemove?: () => void
}

const nextColor = { [TILE.gray]: TILE.yellow, [TILE.yellow]: TILE.green, [TILE.green]: TILE.gray }

export function SolverGuess({ guess, number, issue, blocking, onChange, onEditModeChange, onFirstTileReady, onRemove }: SolverGuessProps) {
  const { editing } = guess
  const focusOnSwitch = useRef(false)
  const removeButton = useRef<HTMLButtonElement>(null)
  const complete = guess.letters.every(Boolean)
  const typing = !complete || editing
  const errorId = `guess-${guess.id}-error`

  useEffect(() => {
    if (issue?.target === 'remove') removeButton.current?.focus()
    if (issue?.target === 'tile') focusGuessTile(guess.id, issue.column)
  }, [guess.id, issue])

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

  function replaceLetters(column: number, value: string) {
    const text = normalizeWordInput(value)
    if (value && !text) return

    const start = text.length === WORD_LENGTH ? 0 : column
    const replacement = text ? [...text.slice(0, WORD_LENGTH - start)] : ['']
    const nextColumn = start + replacement.length
    if (replacement.length === 1 && replacement[0] === guess.letters[start]) {
      if (text && nextColumn < WORD_LENGTH) focusGuessTile(guess.id, nextColumn)
      return
    }

    const letters = [...guess.letters]
    letters.splice(start, replacement.length, ...replacement)
    changeLetters(letters, text ? nextColumn : undefined)
  }

  function handleLetterInput(event: ChangeEvent<HTMLInputElement>, column: number) {
    const input = event.nativeEvent
    const inserted = input instanceof InputEvent ? input.data : null
    replaceLetters(column, inserted ?? event.currentTarget.value)
  }

  function pasteLetters(event: ClipboardEvent<HTMLInputElement>, column: number) {
    event.preventDefault()
    const text = event.clipboardData.getData('text')
    if (text) replaceLetters(column, text)
  }

  function handleTileKeys(event: KeyboardEvent<HTMLElement>, column: number) {
    ignoreRepeatedEnter(event)

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const direction = event.key === 'ArrowLeft' ? -1 : 1
      focusGuessTile(guess.id, Math.max(0, Math.min(WORD_LENGTH - 1, column + direction)))
      return
    }

    if (typing && /^[a-z]$/i.test(event.key) && !event.nativeEvent.isComposing
      && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      replaceLetters(column, event.key)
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
    <fieldset
      className="solver-attempt"
      data-blocking={blocking || undefined}
      aria-describedby={issue ? errorId : blocking ? 'solver-result-message' : undefined}
    >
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
                onEditModeChange(!editing)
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
              aria-describedby={issue?.target === 'remove' ? errorId : undefined}
              ref={removeButton}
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
          const invalid = (issue?.target === 'tile' && issue.column === column) || undefined
          if (typing) {
            return (
              <input
                key={column}
                id={id}
                className="tile solver-letter"
                data-tone={tone}
                data-letter={letter || undefined}
                aria-label={`Guess ${number}, letter ${column + 1}`}
                aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={letter}
                ref={(tile) => registerTile(tile, column)}
                onFocus={(event) => event.currentTarget.select()}
                onClick={(event) => event.currentTarget.select()}
                onChange={(event) => handleLetterInput(event, column)}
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
              aria-invalid={invalid}
              aria-describedby={invalid ? errorId : undefined}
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
      {issue && <p className="error" id={errorId} role="alert">{issue.message}</p>}
    </fieldset>
  )
}
