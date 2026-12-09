import { WORD_LENGTH } from './wordle'
import type { RowPattern, Tile } from './wordle'
import { loadWords } from './dictionary'

export type WordleAttempt = {
  guess: string
  feedback: RowPattern
}

type SolverExports = {
  memory: WebAssembly.Memory
  _initialize: () => void
  malloc: (size: number) => number
  free: (address: number) => void
  score_wordle: (answer: number, guess: number, results: number) => void
  solve_wordoodle: (
    answer: number,
    dictionary: number,
    wordCount: number,
    rows: number,
    rowCount: number,
    results: number,
    seed: number,
  ) => void
  solve_wordle: (
    dictionary: number,
    wordCount: number,
    guesses: number,
    rows: number,
    rowCount: number,
    results: number,
  ) => number
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function loadWasm() {
  const response = await fetch(`${import.meta.env.BASE_URL}solver.wasm`)
  if (!response.ok) {
    throw new Error('The solver could not be downloaded.')
  }

  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    // malloc can grow memory, so the adapter creates a fresh view afterward
    env: { emscripten_notify_memory_growth: () => {} },
  })
  const solver = instance.exports as SolverExports
  solver._initialize()
  return solver
}

let solverAssets: Promise<[SolverExports, Uint8Array]> | undefined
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
    loadWords().then((words) => encoder.encode(words.join(''))),
  ]).catch((error: unknown) => {
    solverAssets = undefined
    throw error
  })
  return solverAssets
}

export async function scorePlayedGuess(answer: string, guess: string): Promise<Tile[]> {
  const solver = await loadSolver()
  return withSolverMemory(solver, WORD_LENGTH * 3, (answerAddress) => {
    const guessAddress = answerAddress + WORD_LENGTH
    const resultsAddress = guessAddress + WORD_LENGTH
    const memory = new Uint8Array(solver.memory.buffer)
    memory.set(encoder.encode(answer), answerAddress)
    memory.set(encoder.encode(guess), guessAddress)
    solver.score_wordle(answerAddress, guessAddress, resultsAddress)
    return Array.from(new Uint8Array(solver.memory.buffer, resultsAddress, WORD_LENGTH)) as Tile[]
  })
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

export async function findGuesses(answer: string, patterns: readonly RowPattern[]): Promise<(string | null)[]> {
  const [solver, dictionary] = await loadSolverAssets()
  const tileBytes = Uint8Array.from(patterns.flat())
  const resultLength = patterns.length * WORD_LENGTH
  const [seed] = crypto.getRandomValues(new Uint32Array(1))

  return withSolverMemory(solver, WORD_LENGTH + dictionary.length + tileBytes.length + resultLength, (address) => {
    const dictionaryAddress = address + WORD_LENGTH
    const rowsAddress = dictionaryAddress + dictionary.length
    const resultsAddress = rowsAddress + tileBytes.length
    const memory = new Uint8Array(solver.memory.buffer)

    memory.set(encoder.encode(answer), address)
    memory.set(dictionary, dictionaryAddress)
    memory.set(tileBytes, rowsAddress)
    solver.solve_wordoodle(
      address, dictionaryAddress, dictionary.length / WORD_LENGTH,
      rowsAddress, patterns.length, resultsAddress, seed,
    )

    const results = new Uint8Array(solver.memory.buffer, resultsAddress, resultLength)
    return patterns.map((_, row) => {
      const offset = row * WORD_LENGTH
      return results[offset] === 0 ? null : decoder.decode(results.subarray(offset, offset + WORD_LENGTH))
    })
  })
}

export async function findPossibleAnswers(attempts: readonly WordleAttempt[]): Promise<string[]> {
  const [solver, dictionary] = await loadSolverAssets()
  const guesses = encoder.encode(attempts.map(({ guess }) => guess).join(''))
  const tileBytes = Uint8Array.from(attempts.flatMap(({ feedback }) => feedback))

  return withSolverMemory(solver, dictionary.length * 2 + guesses.length + tileBytes.length, (dictionaryAddress) => {
    const guessesAddress = dictionaryAddress + dictionary.length
    const rowsAddress = guessesAddress + guesses.length
    const resultsAddress = rowsAddress + tileBytes.length
    const memory = new Uint8Array(solver.memory.buffer)

    memory.set(dictionary, dictionaryAddress)
    memory.set(guesses, guessesAddress)
    memory.set(tileBytes, rowsAddress)
    const count = solver.solve_wordle(
      dictionaryAddress, dictionary.length / WORD_LENGTH,
      guessesAddress, rowsAddress, attempts.length, resultsAddress,
    )

    const results = new Uint8Array(solver.memory.buffer, resultsAddress, count * WORD_LENGTH)
    return Array.from({ length: count }, (_, index) => {
      const offset = index * WORD_LENGTH
      return decoder.decode(results.subarray(offset, offset + WORD_LENGTH))
    })
  })
}
