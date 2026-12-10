import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/play/playState.ts'])
after(app.close)
const [{
  PLAY_STORAGE_KEY,
  readLatestPlayState,
  readPlayState,
  recordPlayedGuess,
  savePlayState,
  startRound,
}] = app.modules

const wrongGuess = { word: 'brisk', feedback: [0, 0, 0, 0, 0] }
const winningGuess = { word: 'apple', feedback: [2, 2, 2, 2, 2] }
const engine = {
  drawAnswer: () => ({ answer: 'apple', remaining: ['crane', 'plume'] }),
  getOutcome: () => 'playing',
}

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

test('new browser rounds use the engine draw and carry over stats', (t) => {
  const game = startRound(engine)
  const won = recordPlayedGuess(game, winningGuess, 'won')
  const drawAnswer = t.mock.method(engine, 'drawAnswer', () => ({ answer: 'plume', remaining: ['crane'] }))
  const next = startRound(engine, won)
  assert.deepEqual(drawAnswer.mock.calls[0].arguments, [['crane', 'plume'], 'apple'])
  assert.equal(next.round.answer, 'plume')
  assert.deepEqual(next.round.guesses, [])
  assert.deepEqual(next.stats, won.stats)
})

test('stats count a sixth-guess win once and put it in the sixth bucket', () => {
  const first = startRound(engine)
  const beforeLast = Array.from({ length: 5 }).reduce((game) => recordPlayedGuess(game, wrongGuess, 'playing'), first)
  assert.equal(beforeLast.stats.played, 0)

  const won = recordPlayedGuess(beforeLast, winningGuess, 'won')
  assert.equal(won.round.outcome, 'won')
  assert.deepEqual(won.stats, { played: 1, wins: 1, streak: 1, bestStreak: 1, distribution: [0, 0, 0, 0, 0, 1] })
  assert.equal(recordPlayedGuess(won, wrongGuess, 'lost'), won)
  assert.deepEqual(first.round.guesses, [])
})

test('stats carry over a best streak and reset the current streak after a loss', () => {
  const firstWin = recordPlayedGuess(startRound(engine), winningGuess, 'won')
  const secondWin = recordPlayedGuess(startRound(engine, firstWin), winningGuess, 'won')
  const lost = Array.from({ length: 6 }).reduce(
    (game, _, index) => recordPlayedGuess(game, wrongGuess, index === 5 ? 'lost' : 'playing'),
    startRound(engine, secondWin),
  )

  assert.deepEqual(lost.stats, { played: 3, wins: 2, streak: 0, bestStreak: 2, distribution: [2, 0, 0, 0, 0, 0] })
  assert.equal(recordPlayedGuess(lost, winningGuess, 'won'), lost)
})

test('the browser keeps the save shape and asks the engine for a restored round outcome', (t) => {
  const oldKey = 'wordleverse.play.v1'
  const storage = useStorage(t, [[oldKey, '{"version":1,"stats":{"played":99}}'], ['unrelated', 'keep']])
  assert.equal(readPlayState(engine), undefined)

  const game = recordPlayedGuess(startRound(engine), winningGuess, 'won')
  assert.equal(savePlayState(game), true)
  assert.equal(Object.hasOwn(JSON.parse(storage.getItem(PLAY_STORAGE_KEY)).round, 'outcome'), false)
  const getOutcome = t.mock.fn(() => 'won')
  assert.deepEqual(readPlayState({ getOutcome }), game)
  assert.deepEqual(getOutcome.mock.calls[0].arguments, ['apple', 'apple', 1])
  assert.equal(storage.getItem(oldKey), null)
  assert.equal(storage.getItem('unrelated'), 'keep')
})

test('broken saves are ignored and failed writes can be retried', (t) => {
  const storage = useStorage(t, [[PLAY_STORAGE_KEY, 'not JSON']])
  assert.equal(readPlayState(engine), undefined)

  const game = startRound(engine)
  for (const broken of [
    { ...game, round: { ...game.round, answer: 'A1PLE' } },
    { ...game, round: { ...game.round, guesses: [{ ...wrongGuess, feedback: [9, 9, 9, 9, 9] }] } },
    { ...game, remaining: ['xyz'] },
    { ...game, stats: { ...game.stats, wins: -1 } },
  ]) {
    storage.setItem(PLAY_STORAGE_KEY, JSON.stringify(broken))
    assert.equal(readPlayState(engine), undefined)
  }

  assert.equal(savePlayState(game), true)
  const next = recordPlayedGuess(game, wrongGuess, 'playing')
  const failingWrite = t.mock.method(storage, 'setItem', () => {
    throw new DOMException('Storage is full.', 'QuotaExceededError')
  })
  assert.equal(savePlayState(next), false)
  assert.deepEqual(readPlayState(engine), game)
  assert.equal(readLatestPlayState(engine, next, true), next)
  failingWrite.mock.restore()
  assert.equal(savePlayState(next), true)
  assert.deepEqual(readLatestPlayState(engine, game, false), next)
})
