import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, mock, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/shared/wordleWasm.ts'])
const [{ findGuesses, findPossibleAnswers, loadPlayEngine, suggestNextGuess }] = app.modules
const wasm = await readFile(new URL('../src/shared/solver.wasm', import.meta.url))
const grayMatches = ['mould', 'shift', 'bulbs', 'ghost', 'pupil', 'folly', 'puppy']
const words = ['apple', 'apply', 'allee', 'ample', 'amble', 'maple', 'crane', ...grayMatches, 'bakes', 'cakes', 'lakes', 'makes', 'blame']
const gray = [0, 0, 0, 0, 0]
const green = [2, 2, 2, 2, 2]
const impossible = [2, 2, 2, 2, 1]

function respondWithAssets(url, binary = wasm) {
  const path = new URL(url, 'https://wordleverse.test').pathname
  if (path === '/shared/solver.wasm') return new Response(binary)
  if (path === '/shared/words.json') return Response.json(words)
  throw new Error(`Unexpected fetch: ${url}`)
}

before(() => {
  mock.method(globalThis, 'fetch', async (url) => respondWithAssets(url))
})

test('the adapter rejects words and feedback that do not fit the engine layout', async () => {
  await assert.rejects(findGuesses('crane\n', [gray]), /five ASCII bytes/)
  await assert.rejects(findPossibleAnswers([{ guess: 'cranes', feedback: gray }]), /five ASCII bytes/)
  await assert.rejects(findGuesses('crane', [[0, 0, 0, 0]]), /five valid tiles/)
  await assert.rejects(findPossibleAnswers([{ guess: 'crane', feedback: [0, 0, 4, 0, 0] }]), /five valid tiles/)
  await assert.rejects(suggestNextGuess(['appl']), /five ASCII bytes/)

  const engine = await loadPlayEngine()
  assert.throws(() => engine.hasWord('cranes'), /five ASCII bytes/)
  assert.throws(() => engine.playGuess('apple', undefined, 0, 'éabcd'), /five ASCII bytes/)
  assert.throws(() => engine.playGuess('apple', 'ape', 1, 'crane'), /five ASCII bytes/)
  assert.throws(() => engine.drawAnswer(['plum']), /five ASCII bytes/)
})

test('the adapter bypasses a broken WebAssembly cache once and rejects an incompatible replacement', async (t) => {
  const staleApp = await loadSource(['/shared/wordleWasm.ts'])
  t.after(staleApp.close)
  const [{ loadPlayEngine: loadEngine }] = staleApp.modules
  const cachedBinary = Uint8Array.of(0)
  let serverBinary = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)
  const cacheModes = []
  t.mock.method(globalThis, 'fetch', async (url, { cache }) => {
    if (new URL(url, 'https://wordleverse.test').pathname === '/shared/solver.wasm') cacheModes.push(cache)
    return respondWithAssets(url, cache === 'reload' ? serverBinary : cachedBinary)
  })

  await assert.rejects(loadEngine(), /incompatible with this build/)
  assert.deepEqual(cacheModes, ['default', 'reload'])
  serverBinary = wasm
  const engine = await loadEngine()
  assert.deepEqual(cacheModes, ['default', 'reload', 'default', 'reload'])
  assert.deepEqual(engine.playGuess('apple', undefined, 0, 'allee'), { feedback: [2, 1, 0, 0, 2], outcome: 'playing' })
})

after(async () => {
  mock.restoreAll()
  await app.close()
})

test('Wordle Solver applies every guess and keeps results in dictionary order', async () => {
  assert.deepEqual(await findPossibleAnswers([{ guess: 'crane', feedback: gray }]), { answers: grayMatches, nextGuess: 'explore' })
  assert.deepEqual(await findPossibleAnswers([
    { guess: 'allee', feedback: [2, 1, 0, 0, 2] },
    { guess: 'puppy', feedback: [1, 0, 2, 0, 0] },
  ]), { answers: ['apple'], nextGuess: 'explore' })
  assert.deepEqual(await findPossibleAnswers([
    { guess: 'crane', feedback: gray },
    { guess: 'crane', feedback: impossible },
  ]), { answers: [], nextGuess: 'explore', firstUnmatchedRow: 1 })
  assert.deepEqual(await findPossibleAnswers([{ guess: 'crane', feedback: impossible }]), {
    answers: [], nextGuess: 'explore', firstUnmatchedRow: 0,
  })
  assert.deepEqual(await findPossibleAnswers([]), { answers: [], nextGuess: 'none' })
})

test('WASM reports solver validation issues with row and column indexes', async () => {
  assert.deepEqual(await findPossibleAnswers([{ guess: 'cr\0ne', feedback: gray }]), {
    issue: { reason: 'incomplete', row: 0, column: 2 },
  })
  assert.deepEqual(await findPossibleAnswers([{ guess: 'qzxqx', feedback: gray }]), {
    issue: { reason: 'unknown-word', row: 0, column: 0 },
  })
  assert.deepEqual(await findPossibleAnswers([{ guess: 'crane', feedback: green }, { guess: '', feedback: gray }]), {
    issue: { reason: 'after-solve', row: 1, column: 0 },
  })
  assert.deepEqual(await findPossibleAnswers([{ guess: 'crane', feedback: green }]), {
    answers: ['crane'], nextGuess: 'none',
  })
})

test('the Play Wordle bridge receives a deck, guess errors, tile colors and outcomes from WASM', async () => {
  const engine = await loadPlayEngine()
  const { answer, remaining } = engine.drawAnswer()
  assert.deepEqual(new Set([answer, ...remaining]), new Set(words))
  assert.equal(engine.drawAnswer(remaining, answer).answer, remaining.at(-1))
  assert.equal(engine.hasWord('apple'), true)
  assert.equal(engine.hasWord('qzxqx'), false)
  assert.deepEqual(engine.playGuess('apple', undefined, 0, 'qzxqx'), { error: 'unknown-word' })
  assert.deepEqual(engine.playGuess('apple', 'apple', 1, 'allee'), { error: 'finished' })
  assert.deepEqual(engine.playGuess('apple', 'crane', 5, 'allee'), { feedback: [2, 1, 0, 0, 2], outcome: 'lost' })
  assert.deepEqual(engine.playGuess('apple', 'crane', 5, 'apple'), { feedback: green, outcome: 'won' })
  assert.equal(engine.getOutcome('apple', 'apple', 1), 'won')
})

test('Wordoodle preserves row order and cycles through distinct matches', async () => {
  const rows = [gray, gray, impossible, gray, gray, gray, gray, gray, gray, green]
  const guesses = await findGuesses('crane', rows)
  assert.equal(guesses.at(-1), 'crane')
  assert.equal(guesses[2], null)

  const repeated = guesses.filter((_, index) => rows[index] === gray)
  const distinct = grayMatches.length
  assert.deepEqual(new Set(repeated.slice(0, distinct)), new Set(grayMatches))
  assert.deepEqual(repeated.slice(distinct), repeated.slice(0, repeated.length - distinct))
  const engine = await loadPlayEngine()
  for (const guess of repeated) {
    assert.deepEqual(engine.playGuess('crane', undefined, 0, guess), { feedback: gray, outcome: 'playing' })
  }
})

test('Wordoodle stops on the first all-green row and keeps earlier unmatched rows', async () => {
  assert.equal(await findGuesses('qzxqx', [green, gray]), null)
  assert.deepEqual(await findGuesses('crane', [green, gray]), ['crane'])
  const guesses = await findGuesses('crane', [gray, impossible, green, gray, green, impossible])
  assert.equal(guesses.length, 3)
  assert.ok(grayMatches.includes(guesses[0]))
  assert.deepEqual(guesses.slice(1), [null, 'crane'])
})

test('Wordoodle uses the random seed when a row has several valid guesses', async (t) => {
  let seed = 1
  t.mock.method(crypto, 'getRandomValues', (values) => {
    values[0] = seed
    return values
  })

  const patterns = grayMatches.map(() => gray)
  const first = await findGuesses('crane', patterns)
  assert.deepEqual(await findGuesses('crane', patterns), first)
  seed = 2
  const second = await findGuesses('crane', patterns)
  assert.notDeepEqual(second, first)
  assert.deepEqual(new Set(second), new Set(first))
})

test('the solver can suggest a stronger guess from outside the possible answers', async () => {
  const answers = ['bakes', 'cakes', 'lakes', 'makes']
  const guess = await suggestNextGuess(answers)
  assert.ok(guess)
  assert.equal(answers.includes(guess), false)
  const engine = await loadPlayEngine()
  const patterns = answers.map((answer) => {
    const turn = engine.playGuess(answer, undefined, 0, guess)
    assert.ok('feedback' in turn)
    return turn.feedback.join('')
  })
  assert.equal(new Set(patterns).size, answers.length)
})

test('the solver prefers a possible answer when guesses narrow the list equally well', async () => {
  assert.equal(await suggestNextGuess(['bakes', 'cakes']), 'bakes')
  assert.equal(await suggestNextGuess(['bakes']), 'bakes')
  assert.equal(await suggestNextGuess(['bakes', 'cakes', 'lakes', 'makes'], 'final'), 'bakes')
  assert.equal(await suggestNextGuess(['bakes'], 'none'), null)
  assert.equal(await suggestNextGuess([]), null)
})
