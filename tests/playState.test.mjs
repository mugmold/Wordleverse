import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/play/playState.ts'])
after(app.close)
const [{
  PLAY_STORAGE_KEY,
  readLatestPlayState,
  readPlayState,
  recordPlayedGuess,
  roundOutcome,
  savePlayState,
  startRound,
}] = app.modules

const wordList = JSON.parse(await readFile(new URL('../public/words.json', import.meta.url), 'utf8'))
const wrongGuess = { word: 'brisk', feedback: [0, 0, 0, 0, 0] }
const winningGuess = { word: 'apple', feedback: [2, 2, 2, 2, 2] }
const oneWord = new Set([winningGuess.word])

function useStorage(t, entries = []) {
  const values = new Map(entries)
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  })
  return storage
}

test('the first answer and remaining deck include all 8,635 words exactly once', () => {
  const dictionary = new Set(wordList)
  const game = startRound(dictionary)
  const deck = [game.round.answer, ...game.remaining]
  assert.equal(deck.length, 8635)
  assert.deepEqual(new Set(deck), dictionary)
  assert.deepEqual(game.round.guesses, [])
  assert.equal(game.stats.played, 0)
})

test('each round draws the next unused word until the deck runs out', (t) => {
  t.mock.method(Math, 'random', () => 0)
  const words = new Set(['apple', 'plume', 'grape'])
  const first = startRound(words)
  const second = startRound(words, first)
  const third = startRound(words, second)

  assert.deepEqual([second.round.answer, third.round.answer], [...first.remaining].reverse())
  assert.deepEqual(new Set([first.round.answer, second.round.answer, third.round.answer]), words)
  assert.deepEqual(third.remaining, [])
  assert.equal(first.remaining.length, 2)
  assert.equal(startRound(words, third).remaining.length, 2)
})

test('the chosen random values change the answer order', (t) => {
  const words = new Set(['apple', 'plume', 'grape'])
  const random = t.mock.method(Math, 'random', () => 0)
  const first = startRound(words)
  random.mock.mockImplementation(() => 0.99)
  const second = startRound(words)

  assert.notEqual(first.round.answer, second.round.answer)
  assert.notDeepEqual(first.remaining, second.remaining)
})

test('a new deck avoids the last answer, and old words are dropped from saved decks', (t) => {
  t.mock.method(Math, 'random', () => 0)
  const words = new Set(['apple', 'plume', 'grape'])
  const first = startRound(words)
  const depleted = { ...first, remaining: ['bogus'] }
  const next = startRound(words, depleted)
  assert.notEqual(next.round.answer, first.round.answer)
  assert.deepEqual(new Set([next.round.answer, ...next.remaining]), words)
  assert.equal(startRound(oneWord, first).round.answer, 'apple')
  assert.throws(() => startRound(new Set()), /answer pool is empty/)
})

test('a win on guess six counts once and lands in the sixth bucket', () => {
  const first = startRound(oneWord)
  const beforeLast = Array.from({ length: 5 }).reduce((game) => recordPlayedGuess(game, wrongGuess), first)
  assert.equal(roundOutcome(beforeLast.round), 'playing')
  assert.equal(beforeLast.stats.played, 0)

  const won = recordPlayedGuess(beforeLast, winningGuess)
  assert.equal(roundOutcome(won.round), 'won')
  assert.deepEqual(won.stats, { played: 1, wins: 1, streak: 1, bestStreak: 1, distribution: [0, 0, 0, 0, 0, 1] })
  assert.equal(recordPlayedGuess(won, wrongGuess), won)
  assert.deepEqual(first.round.guesses, [])
})

test('wins update the streak and a loss resets the current streak', () => {
  const firstWin = recordPlayedGuess(startRound(oneWord), winningGuess)
  const secondWin = recordPlayedGuess(startRound(oneWord, firstWin), winningGuess)
  const lost = Array.from({ length: 6 }).reduce(
    (game) => recordPlayedGuess(game, wrongGuess),
    startRound(oneWord, secondWin),
  )

  assert.equal(roundOutcome(lost.round), 'lost')
  assert.deepEqual(lost.stats, { played: 3, wins: 2, streak: 0, bestStreak: 2, distribution: [2, 0, 0, 0, 0, 0] })
  assert.equal(recordPlayedGuess(lost, winningGuess), lost)
})

test('a new save discards the old game and restores progress on read', (t) => {
  const oldKey = 'wordleverse.play.v1'
  const storage = useStorage(t, [[oldKey, '{"version":1,"stats":{"played":99}}'], ['unrelated', 'keep']])
  assert.equal(readPlayState(), undefined)

  const game = recordPlayedGuess(startRound(oneWord), wrongGuess)
  assert.equal(savePlayState(game), true)
  assert.deepEqual(readPlayState(), game)
  assert.equal(storage.getItem(oldKey), null)
  assert.equal(storage.getItem('unrelated'), 'keep')
})

test('broken saves are ignored and failed writes can be retried', (t) => {
  const storage = useStorage(t, [[PLAY_STORAGE_KEY, 'not JSON']])
  assert.equal(readPlayState(), undefined)

  const game = startRound(oneWord)
  for (const broken of [
    { ...game, round: { ...game.round, answer: 'A1PLE' } },
    { ...game, round: { ...game.round, guesses: [{ ...wrongGuess, feedback: [9, 9, 9, 9, 9] }] } },
    { ...game, remaining: ['xyz'] },
    { ...game, stats: { ...game.stats, wins: -1 } },
  ]) {
    storage.setItem(PLAY_STORAGE_KEY, JSON.stringify(broken))
    assert.equal(readPlayState(), undefined)
  }

  assert.equal(savePlayState(game), true)
  const next = recordPlayedGuess(game, wrongGuess)
  const failingWrite = t.mock.method(storage, 'setItem', () => {
    throw new DOMException('Storage is full.', 'QuotaExceededError')
  })
  assert.equal(savePlayState(next), false)
  assert.deepEqual(readPlayState(), game)
  assert.equal(readLatestPlayState(next, true), next)
  failingWrite.mock.restore()
  assert.equal(savePlayState(next), true)
  assert.deepEqual(readLatestPlayState(game, false), next)
})
