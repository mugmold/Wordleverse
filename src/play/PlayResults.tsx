import { useEffect, useRef, useState } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { ignoreRepeatedEnter } from '../shared/keyboard'
import { ROW_COUNT } from '../shared/wordle'
import type { PlayState } from './playState'

type PlayResultsProps = {
  game: PlayState
  reveal: boolean
  canStartNewGame: boolean
  saveWarning?: string
  onClose: () => void
  onNewGame: () => void
}

const revealDuration = 1500

export function PlayResults({ game, reveal, canStartNewGame, saveWarning, onClose, onNewGame }: PlayResultsProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const newGameButton = useRef<HTMLButtonElement>(null)
  const [locked, setLocked] = useState(reveal)
  const { round, stats } = game
  const outcome = round.outcome
  const finished = outcome !== 'playing'
  const winRate = stats.played ? Math.round(100 * stats.wins / stats.played) : 0
  const largestBucket = Math.max(1, ...stats.distribution)
  const title = { won: 'You won!', lost: 'Out of guesses', playing: 'Your stats' }[outcome]
  const newGameDisabled = locked || !canStartNewGame

  useEffect(() => {
    const panel = dialog.current
    if (panel && !panel.open) panel.showModal()
  }, [])

  useEffect(() => {
    if (!reveal) return
    const timer = window.setTimeout(() => setLocked(false), revealDuration)
    return () => window.clearTimeout(timer)
  }, [reveal])

  useEffect(() => {
    if (reveal && !newGameDisabled) newGameButton.current?.focus()
  }, [reveal, newGameDisabled])

  return (
    <dialog
      className="play-results"
      data-outcome={outcome}
      data-reveal={reveal}
      aria-labelledby="play-results-title"
      aria-describedby={saveWarning ? 'play-save-warning' : undefined}
      ref={dialog}
      onClose={onClose}
      onCancel={(event) => { if (locked) event.preventDefault() }}
    >
      <header className={finished ? 'play-results-heading round-result' : 'play-results-heading'}>
        {!locked && (
          <button
            className="text-button close-results"
            type="button"
            aria-label="Close statistics"
            onClick={() => dialog.current?.close()}
          >
            <span className="close-icon" aria-hidden="true" />
          </button>
        )}
        {outcome === 'won' && (
          <span className="win-sparks" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
        )}
        <h2 id="play-results-title">{title}</h2>
        {finished && (
          <>
            <p>{outcome === 'won' ? `Solved in ${round.guesses.length} of ${ROW_COUNT} guesses.` : 'The answer was'}</p>
            <div className="result-word" aria-label={`Answer: ${round.answer.toUpperCase()}`} role="img">
              {[...round.answer.toUpperCase()].map((letter, index) => <span key={index} aria-hidden="true">{letter}</span>)}
            </div>
          </>
        )}
      </header>

      <dl className="play-stats">
        <div><dt>Played</dt><dd>{stats.played}</dd></div>
        <div><dt>Win rate</dt><dd>{winRate}%</dd></div>
        <div><dt>Current streak</dt><dd>{stats.streak}</dd></div>
        <div><dt>Best streak</dt><dd>{stats.bestStreak}</dd></div>
      </dl>

      <section className="play-distribution" aria-labelledby="wins-by-guess">
        <h3 id="wins-by-guess">Wins by guess</h3>
        <ol role="list">
          {stats.distribution.map((count, index) => (
            <li key={index} data-current={outcome === 'won' && round.guesses.length === index + 1}>
              <span className="sr-only">{index + 1} guesses, {count} wins</span>
              <span aria-hidden="true">{index + 1}</span>
              <span className="distribution-track" aria-hidden="true">
                <span style={{ inlineSize: `${100 * count / largestBucket}%` }} />
              </span>
              <span aria-hidden="true">{count}</span>
            </li>
          ))}
        </ol>
      </section>

      {saveWarning && <p className="error" id="play-save-warning">{saveWarning}</p>}

      {finished && (
        <button
          className="primary-button play-new-game"
          type="button"
          disabled={newGameDisabled}
          onClick={onNewGame}
          onKeyDown={ignoreRepeatedEnter}
          ref={newGameButton}
        >
          {newGameDisabled ? <LoadingIndicator>New game</LoadingIndicator> : 'New game'}
        </button>
      )}
      {reveal && <p className="sr-only" role="status">{locked ? 'Round complete.' : 'Result controls are ready.'}</p>}
    </dialog>
  )
}
