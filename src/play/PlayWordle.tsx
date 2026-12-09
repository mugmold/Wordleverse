import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { SiteHeader } from '../shared/SiteHeader'
import { loadWords } from '../shared/dictionary'
import { WORD_LENGTH } from '../shared/wordle'
import { scorePlayedGuess } from '../shared/wordleWasm'
import { PlayBoard } from './PlayBoard'
import { PlayKeyboard } from './PlayKeyboard'
import { PlayResults } from './PlayResults'
import { describeFeedback } from './feedback'
import {
  PLAY_STORAGE_KEY,
  readLatestPlayState,
  readPlayState,
  recordPlayedGuess,
  roundOutcome,
  savePlayState,
  startRound,
} from './playState'

export function PlayWordle() {
  const [game, setGame] = useState(readPlayState)
  const [words, setWords] = useState<ReadonlySet<string>>()
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState<{ text: string; error: boolean }>()
  const [statsView, setStatsView] = useState<'summary' | 'round-end'>()
  const [checking, setChecking] = useState(false)
  const gameNeedsSave = useRef(false)
  const submitting = useRef(false)
  const board = useRef<HTMLOListElement>(null)
  const round = game?.round
  const finished = round !== undefined && roundOutcome(round) !== 'playing'

  useEffect(() => {
    let cancelled = false
    void loadWords().then((list) => {
      if (cancelled) return
      const dictionary = new Set(list)
      const saved = readPlayState()
      const next = saved && dictionary.has(saved.round.answer) ? saved : startRound(dictionary, saved)
      if (next !== saved) gameNeedsSave.current = !savePlayState(next)
      setGame(next)
      setWords(dictionary)
    }).catch(() => {
      if (!cancelled) setLoadError(true)
    })
    return () => { cancelled = true }
  }, [loadAttempt])

  useEffect(() => {
    function syncGame(event: StorageEvent) {
      if (event.key !== PLAY_STORAGE_KEY) return
      const saved = readPlayState()
      if (!saved) return
      gameNeedsSave.current = false
      setGame(saved)
      setDraft('')
      setMessage(undefined)
      setStatsView(undefined)
    }
    window.addEventListener('storage', syncGame)
    return () => window.removeEventListener('storage', syncGame)
  }, [])

  function newGame() {
    if (!words || !game || submitting.current) return
    const latest = readLatestPlayState(game, gameNeedsSave.current)
    const next = latest.round.id === game.round.id ? startRound(words, latest) : latest
    if (next !== latest) gameNeedsSave.current = !savePlayState(next)
    setGame(next)
    setDraft('')
    setMessage(undefined)
    setStatsView(undefined)
  }

  async function submitGuess() {
    if (!game || !words || finished || submitting.current) return
    if (draft.length !== WORD_LENGTH) {
      setMessage({ text: 'Enter five letters.', error: true })
      return
    }
    const word = draft.toLowerCase()
    if (!words.has(word)) {
      setMessage({ text: 'That word isn’t in the dictionary.', error: true })
      return
    }

    submitting.current = true
    setMessage(undefined)
    setChecking(true)
    try {
      const feedback = await scorePlayedGuess(game.round.answer, word)
      const latest = readLatestPlayState(game, gameNeedsSave.current)
      if (latest.round.id !== game.round.id || latest.round.guesses.length !== game.round.guesses.length) {
        setGame(latest)
        setDraft('')
        return
      }
      const guess = { word, feedback }
      const next = recordPlayedGuess(latest, guess)
      gameNeedsSave.current = !savePlayState(next)
      setGame(next)
      setDraft('')
      setMessage({ text: describeFeedback(guess), error: false })
      if (roundOutcome(next.round) !== 'playing') setStatsView('round-end')
    } catch {
      setMessage({ text: 'Couldn’t check the guess. Try again.', error: true })
    } finally {
      submitting.current = false
      setChecking(false)
    }
  }

  function pressKey(key: string) {
    if (!words || finished || statsView || submitting.current) return
    if (key === 'Enter') {
      void submitGuess()
    } else {
      setMessage(undefined)
      setDraft((current) => key === 'Backspace'
        ? current.slice(0, -1)
        : (current + key.toUpperCase()).slice(0, WORD_LENGTH))
    }
  }

  const handlePhysicalKey = useEffectEvent((event: KeyboardEvent) => {
    if (!words || statsView || finished || event.defaultPrevented || event.isComposing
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
            <button className="text-button stats-button" type="button" disabled={!game || checking} onClick={() => setStatsView('summary')}>
              <span className="stats-icon" aria-hidden="true"><i /><i /><i /></span>
              Stats
            </button>
          )}
        </div>
        <PlayBoard round={round} draft={draft} finished={finished} ref={board} />

        <div className="play-status" role="status">
          {loadError && 'Couldn’t load the word list.'}
          {!words && !loadError && <LoadingIndicator>Getting the puzzle ready…</LoadingIndicator>}
          {checking && <LoadingIndicator>Checking guess…</LoadingIndicator>}
          {message && <span className={message.error ? 'error' : 'sr-only'}>{message.text}</span>}
          {loadError && <button className="text-button" type="button" onClick={() => {
            setLoadError(false)
            setLoadAttempt(loadAttempt + 1)
          }}>Try again</button>}
        </div>

        {finished ? (
          <div className="play-finished">
            <button className="text-button outline-button" type="button" onClick={() => setStatsView('summary')}>View results</button>
            <button className="primary-button" type="button" disabled={!words} onClick={newGame}>New game</button>
          </div>
        ) : (
          <PlayKeyboard guesses={round?.guesses} disabled={!words || checking} onKeyPress={pressKey} />
        )}
      </main>
      {statsView && game && (
        <PlayResults
          key={statsView}
          game={game}
          reveal={statsView === 'round-end'}
          canStartNewGame={Boolean(words)}
          onClose={() => setStatsView(undefined)}
          onNewGame={newGame}
        />
      )}
    </>
  )
}
