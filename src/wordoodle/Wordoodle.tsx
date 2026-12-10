import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { NoMatchNotification } from '../shared/NoMatchNotification'
import { SiteHeader } from '../shared/SiteHeader'
import { TILE_STYLE, WORD_PATTERN } from '../shared/wordle'
import type { Tile } from '../shared/wordle'
import { findGuesses } from '../shared/wordleWasm'
import { AnswerSearch } from './AnswerSearch'
import { ShareResult } from './ShareResult'
import { TileCanvas } from './TileCanvas'
import { EXAMPLE, PALETTE, blankCanvas, paintTile } from './canvas'

type Submission =
  | { state: 'searching' }
  | { state: 'invalid-answer'; message: string }
  | { state: 'failed' }
  | { state: 'complete'; requestId: number; answer: string; guesses: readonly (string | null)[] }

export function Wordoodle() {
  const [answer, setAnswer] = useState('')
  const [canvas, setCanvas] = useState(blankCanvas)
  const [paint, setPaint] = useState<Tile>(PALETTE[0])
  const [submission, setSubmission] = useState<Submission>()
  const answerInput = useRef<HTMLInputElement>(null)
  const requestSequence = useRef(0)
  const answerIssue = submission?.state === 'invalid-answer' ? submission : undefined
  const result = submission?.state === 'complete' ? submission : undefined
  const matchedGuesses = result?.guesses.every((guess) => guess !== null) ? result.guesses : undefined
  const unmatchedRows = result?.guesses.flatMap((guess, index) => guess === null ? [index + 1] : []) ?? []
  const unmatchedLabel = unmatchedRows.length
    ? `${unmatchedRows.length === 1 ? 'Row' : 'Rows'} ${unmatchedRows.join(', ')}`
    : ''
  const searching = submission?.state === 'searching'

  useEffect(() => {
    const input = answerInput.current
    if (!answerIssue || !input) return
    input.focus()
    input.select()
  }, [answerIssue])

  function paintCanvasTile(row: number, column: number) {
    const next = paintTile(canvas, row, column, paint)
    if (next === canvas) return

    setCanvas(next)
    setSubmission(undefined)
  }

  function loadExample() {
    setAnswer(EXAMPLE.answer)
    setCanvas(EXAMPLE.canvas)
    setSubmission(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching) return

    const normalizedAnswer = answer.trim().toLowerCase()
    if (!WORD_PATTERN.test(normalizedAnswer)) {
      setSubmission({ state: 'invalid-answer', message: 'Enter a word with five letters (A–Z).' })
      return
    }

    const pending: Submission = { state: 'searching' }
    const requestId = ++requestSequence.current
    setSubmission(pending)
    try {
      const guesses = await findGuesses(normalizedAnswer, canvas)
      if (!guesses) {
        setSubmission((current) => current === pending
          ? { state: 'invalid-answer', message: 'That word isn’t in the Wordleverse dictionary.' }
          : current)
        return
      }

      setSubmission((current) => current === pending
        ? { state: 'complete', requestId, answer: normalizedAnswer, guesses }
        : current)
    } catch {
      setSubmission((current) => current === pending ? { state: 'failed' } : current)
    }
  }

  return (
    <>
      <SiteHeader />

      {result && unmatchedLabel && (
        <NoMatchNotification key={result.requestId} detail={unmatchedLabel} />
      )}

      <main>
        <h1 className="tool-title">Wordoodle</h1>
        <form className="workspace" onSubmit={submit} noValidate>
          <div className="controls">
            <AnswerSearch
              value={answer}
              error={answerIssue?.message}
              inputRef={answerInput}
              onChange={(value) => {
                if (value !== answer) {
                  setAnswer(value)
                  setSubmission(undefined)
                }
              }}
            />

            <fieldset className="paint-field">
              <legend>Paint color</legend>
              <div className="palette">
                {PALETTE.map((color) => {
                  const { label, tone } = TILE_STYLE[color]
                  return (
                    <button
                      key={color}
                      className="paint"
                      type="button"
                      aria-label={label}
                      aria-pressed={paint === color}
                      data-tone={tone}
                      onClick={() => setPaint(color)}
                    />
                  )
                })}
              </div>
              <p className="paint-hint" id="paint-hint">
                Enter the Wordle answer, then pick a color and click the tiles to make your pattern.
                {' '}When you’re ready, hit <strong>Find guesses</strong>.
              </p>
              <button className="text-button outline-button wordoodle-example" type="button" onClick={loadExample}>
                Try example
              </button>
            </fieldset>
          </div>

          <TileCanvas canvas={canvas} result={result} onPaint={paintCanvasTile} />

          <div className="actions">
            <button className="primary-button" type="submit" aria-disabled={searching} aria-busy={searching}>
              {searching ? <LoadingIndicator>Finding guesses…</LoadingIndicator> : 'Find guesses'}
            </button>
            <button
              className="text-button outline-button"
              type="button"
              onClick={() => {
                setCanvas(blankCanvas())
                setSubmission(undefined)
              }}
            >
              Clear grid
            </button>
          </div>
          <p className="solve-status error" role="status">
            {searching && <span className="sr-only">Finding guesses…</span>}
            {submission?.state === 'failed' && 'Could not run the solver. Try again.'}
            {unmatchedLabel && (
              <><strong>NOT POSSIBLE</strong> · {unmatchedLabel}</>
            )}
            {matchedGuesses && <span className="sr-only">Matching guesses are displayed in the grid.</span>}
          </p>
          {result && matchedGuesses && (
            <ShareResult key={result.requestId} answer={result.answer} canvas={canvas} guesses={matchedGuesses} />
          )}
        </form>
      </main>
    </>
  )
}
