import { loadWords } from './dictionary'
import { fetchAsset } from './fetchAsset'
import solverUrl from './solver.wasm?url&no-inline'
import { TILE, WORD_LENGTH, WORD_PATTERN } from './wordle'
import type { RowPattern, Tile } from './wordle'

export type WordleAttempt = {
  guess: string
  feedback: RowPattern
}

const outcomes = ['playing', 'won', 'lost'] as const
const nextGuessModes = ['none', 'explore', 'final'] as const
const attemptErrors = [undefined, 'incomplete', 'unknown-word', 'after-solve', 'too-many'] as const

export type RoundOutcome = (typeof outcomes)[number]
export type NextGuessMode = (typeof nextGuessModes)[number]
export type SolverIssue = { reason: NonNullable<(typeof attemptErrors)[number]>; row: number; column: number }
export type PlayTurn =
  | { feedback: RowPattern; outcome: RoundOutcome }
  | { error: 'unknown-word' | 'finished' }

type AnswerAnalysis =
  | { issue: SolverIssue }
  | { answers: string[]; nextGuess: NextGuessMode; firstUnmatchedRow?: number }

type SolverExports = {
  memory: WebAssembly.Memory
  _initialize: () => void
  malloc: (size: number) => number
  free: (address: number) => void
  wordle_has_word: (dictionary: number, wordCount: number, word: number) => number
  wordle_round_outcome: (answer: number, lastGuess: number, played: number) => number
  play_wordle_guess: (
    dictionary: number, wordCount: number, answer: number, lastGuess: number, played: number, guess: number, output: number,
  ) => number
  draw_wordle_answer: (
    dictionary: number, wordCount: number, remaining: number, remainingCount: number, previous: number, output: number, seed: number,
  ) => number
  solve_wordoodle: (
    answer: number,
    dictionary: number,
    wordCount: number,
    rows: number,
    rowCount: number,
    results: number,
    seed: number,
  ) => number
  solve_wordle: (
    dictionary: number,
    wordCount: number,
    guesses: number,
    rows: number,
    rowCount: number,
    results: number,
    metadata: number,
  ) => number
  suggest_wordle_guess: (
    dictionary: number,
    wordCount: number,
    answers: number,
    answerCount: number,
    mode: number,
    result: number,
  ) => number
}

type SolverAssets = [SolverExports, Uint8Array]
type DictionaryMemory = {
  solver: SolverExports
  memory: Uint8Array
  dictionaryAddress: number
  dataAddress: number
  wordCount: number
}

const solverFunctions = [
  '_initialize', 'malloc', 'free', 'wordle_has_word', 'wordle_round_outcome',
  'play_wordle_guess', 'draw_wordle_answer', 'solve_wordoodle', 'solve_wordle', 'suggest_wordle_guess',
] satisfies readonly (keyof SolverExports)[]
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const incompleteWordPattern = /^[a-z\0]{5}$/
const analysisMetadataSize = 5

function packWords(words: readonly string[], pattern = WORD_PATTERN): Uint8Array {
  for (const word of words) {
    if (word.length !== WORD_LENGTH || !pattern.test(word)) {
      throw new Error('Each engine word must contain five ASCII bytes.')
    }
  }
  return encoder.encode(words.join(''))
}

function isTile(value: number): value is Tile {
  return value === TILE.gray || value === TILE.yellow || value === TILE.green
}

function packPatterns(patterns: readonly RowPattern[]): Uint8Array {
  const packed = new Uint8Array(patterns.length * WORD_LENGTH)
  for (const [row, pattern] of patterns.entries()) {
    if (pattern.length !== WORD_LENGTH || !Array.from(pattern).every(isTile)) {
      throw new Error('Each engine row must contain five valid tiles.')
    }
    packed.set(pattern, row * WORD_LENGTH)
  }
  return packed
}

async function fetchSolver(cache: RequestCache): Promise<SolverExports | null> {
  const binary = await fetchAsset(solverUrl, (response) => response.arrayBuffer(), cache)
  try {
    const { instance } = await WebAssembly.instantiate(binary, {
      // malloc can grow memory, so the adapter creates a fresh view afterward
      env: { emscripten_notify_memory_growth: () => {} },
    })
    if (!(instance.exports.memory instanceof WebAssembly.Memory)
        || solverFunctions.some((name) => typeof instance.exports[name] !== 'function')) {
      return null
    }
    const solver = instance.exports as SolverExports
    solver._initialize()
    return solver
  } catch (error) {
    if (error instanceof WebAssembly.CompileError || error instanceof WebAssembly.LinkError) return null
    throw error
  }
}

async function loadWasm() {
  const solver = await fetchSolver('default') ?? await fetchSolver('reload')
  if (!solver) throw new Error('The WebAssembly engine is incompatible with this build.')
  return solver
}

let solverAssets: Promise<SolverAssets> | undefined
let wasmModule: Promise<SolverExports> | undefined

function loadSolver() {
  wasmModule ??= loadWasm().catch((error: unknown) => {
    wasmModule = undefined
    throw error
  })
  return wasmModule
}

function loadSolverAssets() {
  solverAssets ??= Promise.all([
    loadSolver(),
    loadWords().then((words) => packWords(words)),
  ]).catch((error: unknown) => {
    solverAssets = undefined
    throw error
  })
  return solverAssets
}

function withSolverMemory<T>(solver: SolverExports, size: number, run: (address: number) => T): T {
  const address = solver.malloc(size)
  if (!address) {
    throw new Error('The solver could not allocate memory.')
  }

  try {
    return run(address)
  } finally {
    solver.free(address)
  }
}

function withDictionaryMemory<T>(
  [solver, dictionary]: SolverAssets,
  size: number,
  run: (data: DictionaryMemory) => T,
): T {
  return withSolverMemory(solver, dictionary.length + size, (dictionaryAddress) => {
    const memory = new Uint8Array(solver.memory.buffer)
    memory.set(dictionary, dictionaryAddress)
    return run({
      solver,
      memory,
      dictionaryAddress,
      dataAddress: dictionaryAddress + dictionary.length,
      wordCount: dictionary.length / WORD_LENGTH,
    })
  })
}

function readFeedback(solver: SolverExports, address: number): Tile[] {
  const feedback = Array.from(new Uint8Array(solver.memory.buffer, address, WORD_LENGTH))
  if (!feedback.every(isTile)) throw new Error('The engine returned an invalid tile.')
  return feedback
}

function readOutcome(code: number): RoundOutcome {
  const outcome = outcomes[code]
  if (outcome === undefined) throw new Error('The engine returned an invalid round outcome.')
  return outcome
}

function readWordResults(solver: SolverExports, address: number, count: number, capacity: number) {
  if (count < 0 || count > capacity) throw new Error('The engine returned an invalid word count.')
  const results = new Uint8Array(solver.memory.buffer, address, count * WORD_LENGTH)
  return Array.from({ length: count }, (_, index) => {
    const offset = index * WORD_LENGTH
    return decoder.decode(results.subarray(offset, offset + WORD_LENGTH))
  })
}

export async function loadPlayEngine() {
  const assets = await loadSolverAssets()
  const [solver, dictionary] = assets

  return {
    hasWord(word: string): boolean {
      const bytes = packWords([word])
      return withDictionaryMemory(assets, bytes.length, ({ memory, dictionaryAddress, wordCount, dataAddress }) => {
        memory.set(bytes, dataAddress)
        return Boolean(solver.wordle_has_word(dictionaryAddress, wordCount, dataAddress))
      })
    },
    getOutcome(answer: string, lastGuess: string | undefined, played: number): RoundOutcome {
      const words = packWords(lastGuess === undefined ? [answer] : [answer, lastGuess])
      return withSolverMemory(solver, words.length, (address) => {
        const memory = new Uint8Array(solver.memory.buffer)
        memory.set(words, address)
        const lastAddress = lastGuess === undefined ? 0 : address + WORD_LENGTH
        return readOutcome(solver.wordle_round_outcome(address, lastAddress, played))
      })
    },
    playGuess(answer: string, lastGuess: string | undefined, played: number, guess: string): PlayTurn {
      const words = packWords(lastGuess === undefined ? [answer, guess] : [answer, guess, lastGuess])
      return withDictionaryMemory(
        assets, words.length + WORD_LENGTH, ({ memory, dictionaryAddress, wordCount, dataAddress }) => {
          const guessAddress = dataAddress + WORD_LENGTH
          const lastAddress = lastGuess === undefined ? 0 : guessAddress + WORD_LENGTH
          const resultAddress = dataAddress + words.length
          memory.set(words, dataAddress)

          const status = solver.play_wordle_guess(
            dictionaryAddress, wordCount, dataAddress, lastAddress, played, guessAddress, resultAddress,
          )
          if (status === -1) return { error: 'unknown-word' }
          if (status === -2) return { error: 'finished' }
          return { feedback: readFeedback(solver, resultAddress), outcome: readOutcome(status) }
        },
      )
    },
    drawAnswer(remaining: readonly string[] = [], previous?: string): { answer: string; remaining: string[] } {
      const words = packWords(previous === undefined ? remaining : [...remaining, previous])
      const [seed] = crypto.getRandomValues(new Uint32Array(1))
      return withDictionaryMemory(
        assets, words.length + dictionary.length, ({ memory, dictionaryAddress, wordCount, dataAddress }) => {
          const previousAddress = previous === undefined ? 0 : dataAddress + remaining.length * WORD_LENGTH
          const resultAddress = dataAddress + words.length
          memory.set(words, dataAddress)

          const count = solver.draw_wordle_answer(
            dictionaryAddress, wordCount, dataAddress, remaining.length, previousAddress, resultAddress, seed,
          )
          const [answer, ...nextRemaining] = readWordResults(solver, resultAddress, count, wordCount)
          if (!answer) throw new Error('The answer pool is empty.')
          return { answer, remaining: nextRemaining }
        },
      )
    },
  }
}

export type PlayEngine = Awaited<ReturnType<typeof loadPlayEngine>>

export async function findGuesses(answer: string, patterns: readonly RowPattern[]): Promise<(string | null)[] | null> {
  const answerBytes = packWords([answer])
  const tileBytes = packPatterns(patterns)
  const [seed] = crypto.getRandomValues(new Uint32Array(1))
  const assets = await loadSolverAssets()

  return withDictionaryMemory(
    assets, WORD_LENGTH + tileBytes.length * 2, ({ solver, memory, dictionaryAddress, wordCount, dataAddress }) => {
      const rowsAddress = dataAddress + WORD_LENGTH
      const resultsAddress = rowsAddress + tileBytes.length
      memory.set(answerBytes, dataAddress)
      memory.set(tileBytes, rowsAddress)
      const count = solver.solve_wordoodle(
        dataAddress, dictionaryAddress, wordCount, rowsAddress, patterns.length, resultsAddress, seed,
      )
      if (count === -1) return null
      return readWordResults(solver, resultsAddress, count, patterns.length).map((word) => word.startsWith('\0') ? null : word)
    },
  )
}

export async function findPossibleAnswers(attempts: readonly WordleAttempt[]): Promise<AnswerAnalysis> {
  const guesses = packWords(attempts.map(({ guess }) => guess.padEnd(WORD_LENGTH, '\0')), incompleteWordPattern)
  const tileBytes = packPatterns(attempts.map(({ feedback }) => feedback))
  const assets = await loadSolverAssets()
  const resultsSize = assets[1].length

  return withDictionaryMemory(
    assets, guesses.length + tileBytes.length + resultsSize + analysisMetadataSize,
    ({ solver, memory, dictionaryAddress, wordCount, dataAddress }) => {
      const rowsAddress = dataAddress + guesses.length
      const resultsAddress = rowsAddress + tileBytes.length
      const metadataAddress = resultsAddress + resultsSize
      memory.set(guesses, dataAddress)
      memory.set(tileBytes, rowsAddress)
      const count = solver.solve_wordle(
        dictionaryAddress, wordCount, dataAddress, rowsAddress, attempts.length, resultsAddress, metadataAddress,
      )

      const [status, row, column, mode, unmatched] = new Uint8Array(solver.memory.buffer, metadataAddress, analysisMetadataSize)
      if (status !== 0) {
        const reason = attemptErrors[status]
        if (!reason || row >= attempts.length || column >= WORD_LENGTH) {
          throw new Error('The engine returned an invalid solver issue.')
        }
        return { issue: { reason, row, column } }
      }
      const nextGuess = nextGuessModes[mode]
      if (nextGuess === undefined) throw new Error('The engine returned an invalid next-guess mode.')
      if (unmatched > attempts.length) throw new Error('The engine returned an invalid unmatched row.')
      const answers = readWordResults(solver, resultsAddress, count, wordCount)
      return unmatched ? { answers, nextGuess, firstUnmatchedRow: unmatched - 1 } : { answers, nextGuess }
    },
  )
}

export async function suggestNextGuess(answers: readonly string[], mode: NextGuessMode = 'explore'): Promise<string | null> {
  if (!answers.length) return null

  const candidates = packWords(answers)
  const assets = await loadSolverAssets()
  return withDictionaryMemory(
    assets, candidates.length + WORD_LENGTH, ({ solver, memory, dictionaryAddress, wordCount, dataAddress }) => {
      const resultAddress = dataAddress + candidates.length
      memory.set(candidates, dataAddress)
      const found = solver.suggest_wordle_guess(
        dictionaryAddress, wordCount, dataAddress, answers.length, nextGuessModes.indexOf(mode), resultAddress,
      )
      return found ? decoder.decode(new Uint8Array(solver.memory.buffer, resultAddress, WORD_LENGTH)) : null
    },
  )
}
