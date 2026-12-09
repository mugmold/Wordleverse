import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, mock, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/shared/wordleWasm.ts'])
const [{ scorePlayedGuess, findGuesses, findPossibleAnswers }] = app.modules
const wasm = await readFile(new URL('../public/solver.wasm', import.meta.url))
const grayMatches = ['mould', 'shift', 'bulbs', 'ghost', 'pupil', 'folly']
const words = ['apple', 'apply', 'allee', 'ample', 'amble', 'maple', 'crane', ...grayMatches]
const gray = [0, 0, 0, 0, 0]
const green = [2, 2, 2, 2, 2]
const impossible = [2, 2, 2, 2, 1]

before(() => {
  mock.method(globalThis, 'fetch', async (url) => {
    if (url === '/solver.wasm') return new Response(wasm)
    if (url === '/words.json') return Response.json(words)
    throw new Error(`Unexpected fetch: ${url}`)
  })
})

after(async () => {
  mock.restoreAll()
  await app.close()
})

test('WASM gives exact matches priority and counts each misplaced letter once', async () => {
  assert.deepEqual(await scorePlayedGuess('apple', 'allee'), [2, 1, 0, 0, 2])
  assert.deepEqual(await scorePlayedGuess('abbey', 'bobby'), [1, 0, 2, 0, 2])
  assert.deepEqual(await scorePlayedGuess('crane', 'crane'), green)
  assert.deepEqual(await scorePlayedGuess('crane', 'mould'), gray)
  assert.deepEqual(await scorePlayedGuess('crane', 'naerc'), [1, 1, 1, 1, 1])
})

test('Wordle Solver applies every guess and keeps results in dictionary order', async () => {
  assert.deepEqual(await findPossibleAnswers([{ guess: 'crane', feedback: gray }]), grayMatches)
  assert.deepEqual(await findPossibleAnswers([
    { guess: 'allee', feedback: [2, 1, 0, 0, 2] },
    { guess: 'puppy', feedback: [1, 0, 2, 0, 0] },
  ]), ['apple'])
  assert.deepEqual(await findPossibleAnswers([
    { guess: 'crane', feedback: green },
    { guess: 'apple', feedback: green },
  ]), [])
  assert.deepEqual(await findPossibleAnswers([]), [])
})

test('Wordoodle preserves row order and cycles through distinct matches', async () => {
  const rows = [gray, green, gray, impossible, gray, gray, gray, gray, gray, gray]
  const guesses = await findGuesses('crane', rows)
  assert.equal(guesses[1], 'crane')
  assert.equal(guesses[3], null)

  const repeated = guesses.filter((_, index) => rows[index] === gray)
  assert.deepEqual(new Set(repeated.slice(0, 6)), new Set(grayMatches))
  assert.deepEqual(repeated.slice(6), repeated.slice(0, 2))
  for (const guess of repeated) assert.deepEqual(await scorePlayedGuess('crane', guess), gray)
})

test('Wordoodle uses the random seed when a row has several valid guesses', async (t) => {
  let seed = 1
  t.mock.method(crypto, 'getRandomValues', (values) => {
    values[0] = seed
    return values
  })

  const patterns = [gray, gray, gray, gray, gray, gray]
  const first = await findGuesses('crane', patterns)
  assert.deepEqual(await findGuesses('crane', patterns), first)
  seed = 2
  const second = await findGuesses('crane', patterns)
  assert.notDeepEqual(second, first)
  assert.deepEqual(new Set(second), new Set(first))
})
