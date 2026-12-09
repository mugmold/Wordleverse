import { ROW_COUNT, TILE, WORD_LENGTH, WORD_PATTERN } from '../shared/wordle'
import type { RowPattern } from '../shared/wordle'

export type PlayedGuess = { word: string; feedback: RowPattern }
export type PlayRound = { id: string; answer: string; guesses: readonly PlayedGuess[] }
export type PlayStats = {
  played: number
  wins: number
  streak: number
  bestStreak: number
  distribution: readonly number[]
}
export type PlayState = { round: PlayRound; remaining: readonly string[]; stats: PlayStats }

export const PLAY_STORAGE_KEY = 'wordleverse.play'

function emptyStats(): PlayStats {
  return { played: 0, wins: 0, streak: 0, bestStreak: 0, distribution: Array<number>(ROW_COUNT).fill(0) }
}

export function roundOutcome({ answer, guesses }: PlayRound) {
  if (guesses.at(-1)?.word === answer) return 'won'
  return guesses.length === ROW_COUNT ? 'lost' : 'playing'
}

function shuffled(words: ReadonlySet<string>) {
  const deck = [...words]
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    const word = deck[swap]
    deck[swap] = deck[index]
    deck[index] = word
  }
  return deck
}

export function startRound(words: ReadonlySet<string>, previous?: PlayState): PlayState {
  const deck = previous?.remaining.filter((word) => words.has(word)) ?? []
  const remaining = deck.length ? deck : shuffled(words)
  const last = remaining.length - 1
  if (last > 0 && remaining[last] === previous?.round.answer) {
    const swap = Math.floor(Math.random() * last)
    const answer = remaining[swap]
    remaining[swap] = remaining[last]
    remaining[last] = answer
  }
  const answer = remaining.pop()
  if (!answer) throw new Error('The answer pool is empty.')

  return {
    round: { id: crypto.getRandomValues(new Uint32Array(2)).join('-'), answer, guesses: [] },
    remaining,
    stats: previous?.stats ?? emptyStats(),
  }
}

export function recordPlayedGuess(state: PlayState, guess: PlayedGuess): PlayState {
  if (roundOutcome(state.round) !== 'playing') return state

  const round = { ...state.round, guesses: [...state.round.guesses, guess] }
  const outcome = roundOutcome(round)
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

export function readPlayState(): PlayState | undefined {
  try {
    const state = JSON.parse(localStorage.getItem(PLAY_STORAGE_KEY) ?? 'null') as Partial<PlayState> | null
    if (!state) return undefined

    const { round, remaining, stats } = state
    if (!round || typeof round.id !== 'string' || !isWord(round.answer)
      || !Array.isArray(round.guesses) || round.guesses.length > ROW_COUNT || !round.guesses.every(isGuess)
      || !Array.isArray(remaining) || !remaining.every(isWord)
      || !stats || ![stats.played, stats.wins, stats.streak, stats.bestStreak].every(isCount)
      || !Array.isArray(stats.distribution) || stats.distribution.length !== ROW_COUNT
      || !stats.distribution.every(isCount)) return undefined

    return { round, remaining, stats }
  } catch {
    return undefined
  }
}

export function readLatestPlayState(current: PlayState, hasUnsavedChanges: boolean): PlayState {
  return hasUnsavedChanges ? current : readPlayState() ?? current
}

export function savePlayState(state: PlayState): boolean {
  let saved = false
  try {
    localStorage.setItem(PLAY_STORAGE_KEY, JSON.stringify(state))
    saved = true
    localStorage.removeItem('wordleverse.play.v1')
  } catch {
    // keep the game playable when browser storage is unavailable
  }
  return saved
}
