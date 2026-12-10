import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = mkdtempSync(join(tmpdir(), 'wordleverse-'))
const executable = join(directory, process.platform === 'win32' ? 'wordle-test.exe' : 'wordle-test')
const cwd = fileURLToPath(new URL('../../', import.meta.url))

try {
  execFileSync(process.env.CXX || 'c++', [
    '-std=c++20', '-Wall', '-Wextra', '-Wpedantic', '-Werror',
    '-I', 'cpp', 'cpp/wordle.cpp', 'cpp/game.cpp', 'tests/native/wordle.test.cpp',
    '-o', executable,
  ], { cwd, stdio: 'inherit' })
  execFileSync(executable, { stdio: 'inherit' })
} finally {
  rmSync(directory, { recursive: true, force: true })
}
