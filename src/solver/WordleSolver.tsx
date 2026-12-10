import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { NoMatchNotification } from '../shared/NoMatchNotification'
import { SiteHeader } from '../shared/SiteHeader'
import { ROW_COUNT } from '../shared/wordle'
import { findPossibleAnswers } from '../shared/wordleWasm'
import type { NextGuessMode, SolverIssue } from '../shared/wordleWasm'
import { NextGuess } from './NextGuess'
import { SolverGuess } from './SolverGuess'
import { focusGuessTile, guessWord, newGuessDraft } from './guessDraft'
import type { GuessDraft, GuessIssue } from './guessDraft'

type Submission =
  | { state: 'invalid'; issue: GuessIssue }
  | { state: 'searching' }
  | { state: 'complete'; requestId: number; answers: readonly string[]; nextGuess: NextGuessMode; firstUnmatchedRow?: number }
  | { state: 'failed' }

type SolverForm = { rows: readonly GuessDraft[]; submission?: Submission }

const answerPageSize = 48

function setRowEditing(rows: readonly GuessDraft[], rowIndex: number, editing: boolean) {
  return rows.map((row, index) => index === rowIndex && row.editing !== editing ? { ...row, editing } : row)
}

function describeIssue(issue: SolverIssue, rows: readonly GuessDraft[]): GuessIssue {
  const row = rows[issue.row]
  const messages = {
    incomplete: 'Enter a five-letter guess.',
    'unknown-word': `${row.letters.join('')} isn’t in the Wordleverse dictionary. Check the letters and try again.`,
    'after-solve': `Wordle ends on guess ${issue.row}. Remove the rows after it.`,
    'too-many': `Wordle allows ${ROW_COUNT} guesses. Remove this row.`,
  }
  const details = { rowId: row.id, message: messages[issue.reason] }
  return issue.reason === 'after-solve' || issue.reason === 'too-many'
    ? { ...details, target: 'remove' }
    : { ...details, target: 'tile', column: issue.column }
}

function describeResult(submission: Submission | undefined) {
  if (submission?.state === 'failed') return 'Couldn’t check your guesses. Try again.'
  if (submission?.state !== 'complete') return ''

  const count = submission.answers.length
  const row = submission.firstUnmatchedRow
  if (row !== undefined) {
    const hint = row === 0 ? 'Check its letters and colors.' : 'Check its colors and earlier guesses.'
    return `Guess ${row + 1} leaves no matches. ${hint}`
  }
  if (count === 0) return 'No words in the dictionary match these rows. Double-check your guesses and colors.'
  return `${count.toLocaleString('en')} ${count === 1 ? 'match' : 'matches'}`
}

export function WordleSolver() {
  const [{ rows, submission }, setForm] = useState<SolverForm>(() => ({ rows: [newGuessDraft(0)] }))
  const [visibleCount, setVisibleCount] = useState(answerPageSize)
  const nextRowId = useRef(1)
  const focusNext = useRef<number>(undefined)
  const nextAnswer = useRef<HTMLLIElement>(null)
  const requestSequence = useRef(0)
  const searching = submission?.state === 'searching'
  const issue = submission?.state === 'invalid' ? submission.issue : undefined
  const result = submission?.state === 'complete' ? submission : undefined
  const answers = result?.answers
  const resultMessage = describeResult(submission)
  const firstNewAnswer = visibleCount > answerPageSize ? visibleCount - answerPageSize : undefined
  const resultAnnouncement = answers && firstNewAnswer !== undefined
    ? `Showing ${Math.min(visibleCount, answers.length).toLocaleString('en')} of ${answers.length.toLocaleString('en')} matches.`
    : resultMessage

  useEffect(() => {
    if (firstNewAnswer !== undefined) nextAnswer.current?.focus()
  }, [firstNewAnswer])

  function updateGuess(guess: GuessDraft) {
    setForm((current) => ({ rows: current.rows.map((row) => row.id === guess.id ? guess : row) }))
  }

  function changeEditMode(rowIndex: number, editing: boolean) {
    setForm((current) => ({ ...current, rows: setRowEditing(current.rows, rowIndex, editing) }))
  }

  function addRow() {
    if (rows.length >= ROW_COUNT) return
    const id = nextRowId.current++
    focusNext.current = id
    setForm((current) => ({ rows: [...current.rows, newGuessDraft(id)] }))
  }

  function removeRow(index: number) {
    if (rows.length === 1) return
    const neighbor = rows[index + 1] ?? rows[index - 1]
    focusGuessTile(neighbor.id)
    setForm((current) => ({ rows: current.rows.filter((_, rowIndex) => index !== rowIndex) }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching) return

    const pending: Submission = { state: 'searching' }
    const requestId = ++requestSequence.current
    setForm((current) => ({ ...current, submission: pending }))
    setVisibleCount(answerPageSize)
    try {
      const analysis = await findPossibleAnswers(rows.map((row) => ({
        guess: guessWord(row),
        feedback: row.feedback,
      })))
      const next: Submission = 'issue' in analysis
        ? { state: 'invalid', issue: describeIssue(analysis.issue, rows) }
        : { state: 'complete', requestId, ...analysis }
      const rejectedRow = 'issue' in analysis && analysis.issue.reason === 'unknown-word' ? analysis.issue.row : undefined
      const conflictingRow = 'answers' in analysis ? analysis.firstUnmatchedRow : undefined
      const rowIndex = rejectedRow ?? conflictingRow
      setForm((current) => {
        if (current.submission !== pending) return current
        const nextRows = rowIndex === undefined
          ? current.rows
          : setRowEditing(current.rows, rowIndex, rejectedRow !== undefined)
        return { rows: nextRows, submission: next }
      })
    } catch {
      setForm((current) => current.submission === pending ? { ...current, submission: { state: 'failed' } } : current)
    }
  }

  return (
    <>
      <SiteHeader />
      {result && result.answers.length === 0 && (
        <NoMatchNotification
          key={result.requestId}
          detail={result.firstUnmatchedRow === undefined ? 'No matching answers' : `Guess ${result.firstUnmatchedRow + 1}`}
        />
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
              issue={issue?.rowId === row.id ? issue : undefined}
              blocking={index === result?.firstUnmatchedRow}
              onChange={updateGuess}
              onEditModeChange={(editing) => changeEditMode(index, editing)}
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

        <p className="sr-only" role="status">{searching ? 'Checking your guesses…' : resultAnnouncement}</p>
        {resultMessage && (
          <section className="solver-results" aria-labelledby="possible-answers">
            <h2 id="possible-answers">Possible answers</h2>
            <p className="solver-result-status" id="solver-result-message">{resultMessage}</p>
            {result && result.answers.length > 0 && result.nextGuess !== 'none' && (
              <NextGuess key={result.requestId} answers={result.answers} mode={result.nextGuess} />
            )}
            {answers && answers.length > 0 && (
              <ul className="solver-word-list" aria-label="Matching answers" role="list">
                {answers.slice(0, visibleCount).map((answer, index) => (
                  <li
                    key={answer}
                    tabIndex={index === firstNewAnswer ? -1 : undefined}
                    ref={index === firstNewAnswer ? nextAnswer : undefined}
                  >
                    {answer.toUpperCase()}
                  </li>
                ))}
              </ul>
            )}
            {answers && visibleCount < answers.length && (
              <button className="text-button outline-button" type="button" onClick={() => setVisibleCount((count) => count + answerPageSize)}>
                Show {Math.min(answerPageSize, answers.length - visibleCount)} more
              </button>
            )}
          </section>
        )}
      </main>
    </>
  )
}
