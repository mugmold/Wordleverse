import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource([
  '/shared/wordle.ts',
  '/wordoodle/canvas.ts',
  '/wordoodle/suggestions.ts',
  '/solver/guessDraft.ts',
  '/play/feedback.ts',
  '/wordoodle/shareText.ts',
])
after(app.close)
const [
  { WORD_PATTERN, normalizeWordInput },
  { blankCanvas, paintTile, nextTileIndex },
  { findPrefixMatches },
  { newGuessDraft, guessTileId, guessWord },
  { describeFeedback, keyboardColors },
  { formatWordoodleShare },
] = app.modules

test('word inputs keep five ASCII letters and discard digits and punctuation', () => {
  assert.equal(normalizeWordInput('c2-Ra né!E'), 'CRANE')
  assert.equal(normalizeWordInput('Alphabet'), 'ALPHA')
  assert.equal(normalizeWordInput('123?'), '')
  assert.equal(WORD_PATTERN.test('crane'), true)
  assert.equal(WORD_PATTERN.test('cr4ne'), false)
  assert.equal(WORD_PATTERN.test('cranes'), false)
})

test('autocomplete keeps dictionary order and caps suggestions at six', () => {
  const words = ['cabin', 'cable', 'cache', 'crane', 'caddy', 'cadet', 'caged', 'cairn']
  assert.deepEqual(findPrefixMatches(words, 'ca'), ['cabin', 'cable', 'cache', 'caddy', 'cadet', 'caged'])
  assert.deepEqual(findPrefixMatches(words, 'cr'), ['crane'])
  assert.deepEqual(findPrefixMatches(words, 'zzz'), [])
})

test('the blank canvas starts gray and each row owns its tiles', () => {
  const canvas = blankCanvas()
  assert.deepEqual(canvas, Array.from({ length: 6 }, () => [0, 0, 0, 0, 0]))
  assert.equal(new Set(canvas).size, canvas.length)
})

test('painting the same color twice clears the tile and preserves other rows', () => {
  const canvas = blankCanvas()
  const green = paintTile(canvas, 2, 1, 2)
  assert.deepEqual(green[2], [0, 2, 0, 0, 0])
  assert.deepEqual(canvas[2], [0, 0, 0, 0, 0])
  assert.equal(green[1], canvas[1])
  assert.deepEqual(paintTile(green, 2, 1, 2), canvas)

  const yellow = paintTile(green, 2, 1, 1)
  assert.deepEqual(yellow[2], [0, 1, 0, 0, 0])
  assert.deepEqual(paintTile(yellow, 2, 1, 1), canvas)
  assert.equal(paintTile(canvas, 2, 1, 0), canvas)
})

test('canvas navigation stays on the grid and supports Home and End', () => {
  const moves = [
    ['ArrowUp', 0, 3, 3],
    ['ArrowDown', 5, 3, 28],
    ['ArrowRight', 2, 4, 14],
    ['ArrowLeft', 2, 0, 10],
    ['ArrowUp', 3, 2, 12],
    ['ArrowDown', 3, 2, 22],
    ['Home', 3, 2, 15],
    ['End', 3, 2, 19],
    ['Enter', 3, 2, null],
  ]
  for (const [key, row, column, target] of moves) {
    assert.equal(nextTileIndex(key, row, column), target, key)
  }
})

test('new solver rows have empty letters, gray feedback and stable tile IDs', () => {
  const first = newGuessDraft(0)
  const next = newGuessDraft(1)
  assert.deepEqual(next, { id: 1, letters: ['', '', '', '', ''], feedback: [0, 0, 0, 0, 0], editing: false })
  assert.notEqual(first.letters, next.letters)
  assert.notEqual(first.feedback, next.feedback)
  assert.equal(guessTileId(next.id, 2), 'guess-1-tile-2')
})

test('the solver input adapter keeps empty tile positions for WebAssembly', () => {
  const crane = { ...newGuessDraft(1), letters: [...'CRANE'] }
  const incomplete = { ...newGuessDraft(7), letters: ['S', 'L', '', '', ''] }
  assert.equal(guessWord(crane), 'crane')
  assert.equal(guessWord(incomplete), 'sl\0\0\0')
})

test('keyboard feedback keeps the strongest mark for each letter', () => {
  const guess = { word: 'allee', feedback: [2, 1, 0, 0, 2] }
  assert.equal(describeFeedback(guess), 'A in place, L elsewhere, L unmatched, E unmatched, E in place')
  assert.deepEqual(keyboardColors([guess, { word: 'loans', feedback: [2, 0, 0, 0, 0] }]), {
    A: 2, E: 2, L: 2, N: 0, O: 0, S: 0,
  })
  assert.deepEqual(keyboardColors([]), {})
})

test('Wordoodle share text keeps the answer, grid and guesses in order', () => {
  assert.equal(formatWordoodleShare('crane', [[2, 0, 2, 0, 0], [0, 0, 0, 0, 0]], ['clasp', 'mould'], 'https://example.com/wordoodle/'), [
    'Wordoodle',
    'Answer · CRANE',
    '',
    '🟩⬛🟩⬛⬛  CLASP',
    '⬛⬛⬛⬛⬛  MOULD',
    '',
    'Made with Wordleverse',
    'https://example.com/wordoodle/',
  ].join('\n'))
})

test('Wordoodle share text ends at the solved row', () => {
  const text = formatWordoodleShare('crane', [[2, 2, 2, 2, 2], [0, 0, 0, 0, 0]], ['crane'], 'https://example.com/wordoodle/')
  assert.match(text, /Answer · CRANE\n\n🟩🟩🟩🟩🟩  CRANE/)
  assert.doesNotMatch(text, /⬛|rows? matched/)
})
