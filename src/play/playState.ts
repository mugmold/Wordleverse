import { ROW_COUNT, TILE, WORD_LENGTH, WORD_PATTERN } from '../shared/wordle'
import type { RowPattern } from '../shared/wordle'
import type { PlayEngine, RoundOutcome } from '../shared/wordleWasm'

export type PlayedGuess = { word: string; feedback: RowPattern }
export type PlayRound = { id: string; answer: string; guesses: readonly PlayedGuess[]; outcome: RoundOutcome }
export type PlayStats = {
  played: number
  wins: number
  streak: number
  bestStreak: number
  distribution: readonly number[]
}
export type PlayState = { round: PlayRound; remaining: readonly string[]; stats: PlayStats }
type StoredPlayState = Omit<PlayState, 'round'> & { round: Omit<PlayRound, 'outcome'> }
type RoundReader = Pick<PlayEngine, 'getOutcome'>

export const PLAY_STORAGE_KEY = 'wordleverse.play'

function emptyStats(): PlayStats {
  return { played: 0, wins: 0, streak: 0, bestStreak: 0, distribution: Array<number>(ROW_COUNT).fill(0) }
}

export function startRound(engine: PlayEngine, previous?: PlayState): PlayState {
  const { answer, remaining } = engine.drawAnswer(previous?.remaining, previous?.round.answer)
  return {
    round: {
      id: crypto.getRandomValues(new Uint32Array(2)).join('-'),
      answer,
      guesses: [],
      outcome: engine.getOutcome(answer, undefined, 0),
    },
    remaining,
    stats: previous?.stats ?? emptyStats(),
  }
}

export function recordPlayedGuess(state: PlayState, guess: PlayedGuess, outcome: RoundOutcome): PlayState {
  if (state.round.outcome !== 'playing') return state

  const round = { ...state.round, guesses: [...state.round.guesses, guess], outcome }
  if (outcome === 'playing') return { ...state, round }

  const stats = state.stats
  const won = outcome === 'won'
  const streak = won ? stats.streak + 1 : 0
  return {
    ...state,
    round,
    stats: {
      played: stats.played + 1,
      wins: stats.wins + Number(won),
      streak,
      bestStreak: Math.max(stats.bestStreak, streak),
      distribution: stats.distribution.map((count, index) => count + Number(won && index === round.guesses.length - 1)),
    },
  }
}

function isWord(value: unknown): value is string {
  return typeof value === 'string' && WORD_PATTERN.test(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isGuess(value: unknown): value is PlayedGuess {
  if (!value || typeof value !== 'object') return false
  const { word, feedback } = value as Partial<PlayedGuess>
  return isWord(word) && Array.isArray(feedback) && feedback.length === WORD_LENGTH
    && feedback.every((tile) => tile === TILE.gray || tile === TILE.yellow || tile === TILE.green)
}

export function readPlayState(engine: RoundReader): PlayState | undefined {
  try {
    const state = JSON.parse(localStorage.getItem(PLAY_STORAGE_KEY) ?? 'null') as Partial<StoredPlayState> | null
    if (!state) return undefined

    const { round, remaining, stats } = state
    if (!round || typeof round.id !== 'string' || !isWord(round.answer)
      || !Array.isArray(round.guesses) || round.guesses.length > ROW_COUNT || !round.guesses.every(isGuess)
      || !Array.isArray(remaining) || !remaining.every(isWord)
      || !stats || ![stats.played, stats.wins, stats.streak, stats.bestStreak].every(isCount)
      || !Array.isArray(stats.distribution) || stats.distribution.length !== ROW_COUNT
      || !stats.distribution.every(isCount)) return undefined

    const outcome = engine.getOutcome(round.answer, round.guesses.at(-1)?.word, round.guesses.length)
    return { round: { ...round, outcome }, remaining, stats }
  } catch {
    return undefined
  }
}

export function readLatestPlayState(engine: RoundReader, current: PlayState, hasUnsavedChanges: boolean): PlayState {
  return hasUnsavedChanges ? current : readPlayState(engine) ?? current
}

export function savePlayState(state: PlayState): boolean {
  let saved = false
  try {
    const { id, answer, guesses } = state.round
    const savedState: StoredPlayState = { round: { id, answer, guesses }, remaining: state.remaining, stats: state.stats }
    localStorage.setItem(PLAY_STORAGE_KEY, JSON.stringify(savedState))
    saved = true
    localStorage.removeItem('wordleverse.play.v1')
  } catch {
    // keep the game playable when browser storage is unavailable
  }
  return saved
}
