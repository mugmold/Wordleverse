import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { SiteHeader } from '../shared/SiteHeader'
import { ignoreRepeatedEnter } from '../shared/keyboard'
import { WORD_LENGTH } from '../shared/wordle'
import { loadPlayEngine } from '../shared/wordleWasm'
import type { PlayEngine } from '../shared/wordleWasm'
import { PlayBoard } from './PlayBoard'
import { PlayKeyboard } from './PlayKeyboard'
import { PlayResults } from './PlayResults'
import { describeFeedback } from './feedback'
import {
  PLAY_STORAGE_KEY,
  readLatestPlayState,
  readPlayState,
  recordPlayedGuess,
  savePlayState,
  startRound,
} from './playState'
import type { PlayState } from './playState'

export function PlayWordle() {
  const [game, setGame] = useState<PlayState>()
  const [engine, setEngine] = useState<PlayEngine>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState<{ text: string; error: boolean }>()
  const [statsView, setStatsView] = useState<'summary' | 'round-end'>()
  const [gameNeedsSave, setGameNeedsSave] = useState(false)
  const board = useRef<HTMLOListElement>(null)
  const newGameButton = useRef<HTMLButtonElement>(null)
  const round = game?.round
  const finished = round !== undefined && round.outcome !== 'playing'
  const saveWarning = gameNeedsSave ? 'Progress couldn’t be saved. Reloading may lose it.' : undefined

  useEffect(() => {
    let cancelled = false
    void loadPlayEngine().then((ready) => {
      if (cancelled) return
      const saved = readPlayState(ready)
      const next = saved && ready.hasWord(saved.round.answer) ? saved : startRound(ready, saved)
      setGameNeedsSave(next !== saved && !savePlayState(next))
      setGame(next)
      setEngine(ready)
    }).catch(() => {
      if (!cancelled) setLoadError(true)
    })
    return () => { cancelled = true }
  }, [loadAttempt])

  useEffect(() => {
    if (!engine) return
    const syncGame = (event: StorageEvent) => {
      if (event.key !== PLAY_STORAGE_KEY) return
      const saved = readPlayState(engine)
      if (!saved) return
      setGameNeedsSave(false)
      setGame(saved)
      setDraft('')
      setMessage(undefined)
      setStatsView(undefined)
    }
    window.addEventListener('storage', syncGame)
    return () => window.removeEventListener('storage', syncGame)
  }, [engine])

  function newGame() {
    if (!engine || !game) return
    const latest = readLatestPlayState(engine, game, gameNeedsSave)
    const next = latest.round.id === game.round.id ? startRound(engine, latest) : latest
    if (next !== latest) setGameNeedsSave(!savePlayState(next))
    setGame(next)
    setDraft('')
    setMessage(undefined)
    setStatsView(undefined)
  }

  function closeStats() {
    setStatsView(undefined)
    if (statsView === 'round-end') newGameButton.current?.focus()
  }

  function submitGuess() {
    if (!game || !engine || finished) return
    if (draft.length !== WORD_LENGTH) {
      setMessage({ text: 'Enter five letters.', error: true })
      return
    }
    const word = draft.toLowerCase()
    try {
      const latest = readLatestPlayState(engine, game, gameNeedsSave)
      if (latest.round.id !== game.round.id || latest.round.guesses.length !== game.round.guesses.length) {
        setGame(latest)
        setDraft('')
        return
      }
      const { answer, guesses } = latest.round
      const turn = engine.playGuess(answer, guesses.at(-1)?.word, guesses.length, word)
      if ('error' in turn) {
        const text = turn.error === 'unknown-word' ? 'That word isn’t in the dictionary.' : 'This round has ended.'
        setMessage({ text, error: true })
        return
      }

      const guess = { word, feedback: turn.feedback }
      const next = recordPlayedGuess(latest, guess, turn.outcome)
      setGameNeedsSave(!savePlayState(next))
      setGame(next)
      setDraft('')
      setMessage({ text: describeFeedback(guess), error: false })
      if (turn.outcome !== 'playing') setStatsView('round-end')
    } catch {
      setMessage({ text: 'Couldn’t check the guess. Try again.', error: true })
    }
  }

  function pressKey(key: string) {
    if (!engine || finished || statsView) return
    if (key === 'Enter') {
      submitGuess()
    } else {
      setMessage(undefined)
      setDraft((current) => key === 'Backspace'
        ? current.slice(0, -1)
        : (current + key.toUpperCase()).slice(0, WORD_LENGTH))
    }
  }

  const handlePhysicalKey = useEffectEvent((event: KeyboardEvent) => {
    if (!engine || statsView || finished || event.defaultPrevented || event.isComposing
      || event.altKey || event.ctrlKey || event.metaKey) return
    const onControl = event.target instanceof HTMLElement && Boolean(event.target.closest('button, a'))
    const isLetter = /^[a-z]$/i.test(event.key)
    if (event.key === 'Enter' && onControl) return
    if (isLetter || event.key === 'Enter' || event.key === 'Backspace') {
      event.preventDefault()
      if (isLetter && onControl) board.current?.focus({ preventScroll: true })
      pressKey(event.key)
    }
  })

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) { handlePhysicalKey(event) }
    window.addEventListener('keydown', handleKeydown)
    return () => window.removeEventListener('keydown', handleKeydown)
  }, [])

  return (
    <>
      <SiteHeader />
      <main className="play-page">
        <div className="play-heading">
          <div>
            <h1 className="tool-title">Play Wordle</h1>
            <p>Classic Wordle with unlimited rounds.</p>
          </div>
          {!finished && (
            <button className="text-button stats-button" type="button" disabled={!game} onClick={() => setStatsView('summary')}>
              <span className="stats-icon" aria-hidden="true"><i /><i /><i /></span>
              Stats
            </button>
          )}
        </div>
        <PlayBoard round={round} draft={draft} finished={finished} ref={board} />

        <div className="play-status" role="status">
          {loadError && 'Couldn’t load the game.'}
          {!engine && !loadError && <LoadingIndicator>Getting the puzzle ready…</LoadingIndicator>}
          {message && <span className={message.error ? 'error' : 'sr-only'}>{message.text}</span>}
          {saveWarning && !statsView && <span className="error">{saveWarning}</span>}
          {loadError && <button className="text-button" type="button" onClick={() => {
            setLoadError(false)
            setLoadAttempt(loadAttempt + 1)
          }}>Try again</button>}
        </div>

        {finished ? (
          <div className="play-finished">
            <button className="text-button outline-button" type="button" onClick={() => setStatsView('summary')}>View results</button>
            <button
              className="primary-button"
              type="button"
              disabled={!engine}
              onClick={newGame}
              onKeyDown={ignoreRepeatedEnter}
              ref={newGameButton}
            >
              New game
            </button>
          </div>
        ) : (
          <PlayKeyboard guesses={round?.guesses} disabled={!engine} onKeyPress={pressKey} />
        )}
      </main>
      {statsView && game && (
        <PlayResults
          key={statsView}
          game={game}
          reveal={statsView === 'round-end'}
          canStartNewGame={Boolean(engine)}
          saveWarning={saveWarning}
          onClose={closeStats}
          onNewGame={newGame}
        />
      )}
    </>
  )
}
