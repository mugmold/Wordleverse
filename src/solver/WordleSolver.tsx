import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { NoMatchNotification } from '../shared/NoMatchNotification'
import { SiteHeader } from '../shared/SiteHeader'
import { ROW_COUNT } from '../shared/wordle'
import { findPossibleAnswers } from '../shared/wordleWasm'
import { SolverGuess } from './SolverGuess'
import { focusGuessTile, newGuessDraft } from './guessDraft'
import type { GuessDraft } from './guessDraft'

type Submission =
  | { state: 'invalid'; rowId: number }
  | { state: 'searching' }
  | { state: 'complete'; requestId: number; answers: readonly string[] }
  | { state: 'failed' }

const answerPageSize = 48

function describeResult(submission: Submission | undefined) {
  if (submission?.state === 'failed') return 'Couldn’t load the solver. Try again.'
  if (submission?.state !== 'complete') return ''

  const count = submission.answers.length
  if (count === 0) return 'No words in the dictionary match these rows. Double-check your guesses and colors.'
  return `${count.toLocaleString('en')} ${count === 1 ? 'match' : 'matches'}`
}

export function WordleSolver() {
  const [rows, setRows] = useState(() => [newGuessDraft(0)])
  const [submission, setSubmission] = useState<Submission>()
  const [visibleCount, setVisibleCount] = useState(answerPageSize)
  const nextRowId = useRef(1)
  const focusNext = useRef<number>(undefined)
  const requestSequence = useRef(0)
  const searching = submission?.state === 'searching'
  const result = submission?.state === 'complete' ? submission : undefined
  const answers = result?.answers
  const resultMessage = describeResult(submission)

  function updateGuess(guess: GuessDraft) {
    setRows((current) => current.map((row) => row.id === guess.id ? guess : row))
    setSubmission(undefined)
  }

  function addRow() {
    if (rows.length >= ROW_COUNT) return
    const id = nextRowId.current++
    focusNext.current = id
    setRows((current) => [...current, newGuessDraft(id)])
    setSubmission(undefined)
  }

  function removeRow(index: number) {
    if (rows.length === 1) return
    const neighbor = rows[index + 1] ?? rows[index - 1]
    focusGuessTile(neighbor.id)
    setRows(rows.filter((_, rowIndex) => index !== rowIndex))
    setSubmission(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching) return

    const incomplete = rows.find(({ letters }) => letters.includes(''))
    if (incomplete) {
      setSubmission({ state: 'invalid', rowId: incomplete.id })
      focusGuessTile(incomplete.id, incomplete.letters.indexOf(''))
      return
    }

    const pending: Submission = { state: 'searching' }
    const requestId = ++requestSequence.current
    setSubmission(pending)
    setVisibleCount(answerPageSize)
    try {
      const answers = await findPossibleAnswers(rows.map(({ letters, feedback }) => ({
        guess: letters.join('').toLowerCase(),
        feedback,
      })))
      setSubmission((current) => current === pending ? { state: 'complete', requestId, answers } : current)
    } catch {
      setSubmission((current) => current === pending ? { state: 'failed' } : current)
    }
  }

  return (
    <>
      <SiteHeader />
      {result && result.answers.length === 0 && (
        <NoMatchNotification key={result.requestId} detail="No matching answers" />
      )}
      <main className="solver-page">
        <h1 className="tool-title">Wordle Solver</h1>
        <p className="solver-instructions" id="solver-instructions">
          Type a guess in the tiles, then tap each letter to cycle through gray, yellow, and green.
        </p>
        <form className="solver-form" aria-describedby="solver-instructions" onSubmit={submit} noValidate>
          {rows.map((row, index) => (
            <SolverGuess
              key={row.id}
              guess={row}
              number={index + 1}
              invalid={submission?.state === 'invalid' && submission.rowId === row.id}
              onChange={updateGuess}
              onRemove={rows.length > 1 ? () => removeRow(index) : undefined}
              onFirstTileReady={(tile) => {
                if (row.id === focusNext.current) {
                  focusNext.current = undefined
                  tile.focus()
                }
              }}
            />
          ))}
          <div className="solver-actions">
            <button className="text-button add-row-button" type="button" disabled={rows.length === ROW_COUNT} onClick={addRow}>
              <span className="add-row-icon" aria-hidden="true" />
              Add row
            </button>
            <button className="primary-button" type="submit" aria-disabled={searching} aria-busy={searching}>
              {searching ? <LoadingIndicator>Finding answers…</LoadingIndicator> : 'Find possible answers'}
            </button>
          </div>
        </form>

        <p className="sr-only" role="status">{searching ? 'Checking your guesses…' : resultMessage}</p>
        {resultMessage && (
          <section className="solver-results" aria-labelledby="possible-answers">
            <h2 id="possible-answers">Possible answers</h2>
            <p className="solver-result-status">{resultMessage}</p>
            {answers && answers.length > 0 && (
              <ul className="solver-word-list" aria-label="Matching answers" role="list">
                {answers.slice(0, visibleCount).map((answer) => <li key={answer}>{answer.toUpperCase()}</li>)}
              </ul>
            )}
            {answers && visibleCount < answers.length && (
              <button className="text-button outline-button" type="button" onClick={() => setVisibleCount(visibleCount + answerPageSize)}>
                Show {Math.min(answerPageSize, answers.length - visibleCount)} more
              </button>
            )}
          </section>
        )}
      </main>
    </>
  )
}
