import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const wasmAsset = /\/assets\/solver-[\w-]+\.wasm$/
const dictionaryAsset = /\/assets\/words-[\w-]+\.json$/

function waitForEngine(page: Page) {
  return page.waitForResponse((response) =>
    response.ok() && wasmAsset.test(new URL(response.url()).pathname),
  )
}

async function enterGuess(page: Page, row: number, letters: string) {
  await page.getByRole('textbox', { name: `Guess ${row}, letter 1` }).click()
  await page.keyboard.type(letters)
}

async function seedPlayRound(page: Page, previousGuesses: number) {
  await page.addInitScript((played) => {
    const key = 'wordleverse.play'
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, JSON.stringify({
      round: {
        id: 'smoke-round',
        answer: 'apple',
        guesses: Array.from({ length: played }, () => ({ word: 'crane', feedback: [0, 0, 1, 0, 2] })),
      },
      remaining: ['level', 'crane'],
      stats: { played: 0, wins: 0, streak: 0, bestStreak: 0, distribution: [0, 0, 0, 0, 0, 0] },
    }))
  }, previousGuesses)
}

test('Wordoodle copies results from the production engine', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('./')
  await page.getByRole('link', { name: /^Wordoodle/ }).click()
  await page.getByRole('combobox', { name: 'Wordle answer' }).fill('CRANE')

  const engine = waitForEngine(page)
  await page.getByRole('button', { name: 'Find guesses', exact: true }).click()
  await engine
  await page.getByRole('button', { name: 'Copy result' }).click()
  await expect(page.getByText('Copied to clipboard.')).toBeVisible()

  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Answer · CRANE')
  expect(text).toMatch(/⬛⬛⬛⬛⬛  [A-Z]{5}/)
  expect(text).toContain(`Made with Wordleverse\n${page.url()}`)
})

test('Wordoodle shows a notification only when a canvas has no match', async ({ page }) => {
  await page.goto('wordoodle/')
  await page.getByRole('combobox', { name: 'Wordle answer' }).fill('CRANE')
  const tiles = page.locator('[data-tile-index]')
  for (let column = 0; column < 5; column++) await tiles.nth(column).click()

  const findGuesses = page.getByRole('button', { name: 'Find guesses', exact: true })
  const notification = page.locator('.solve-notification')
  const status = page.locator('.solve-status')
  await findGuesses.click()
  await expect(page.getByRole('button', { name: 'Copy result' })).toBeVisible()
  await expect(notification).toHaveCount(0)
  await expect(status).toHaveAttribute('role', 'status')
  await expect(status).toHaveText('Matching guesses are displayed in the grid.')

  await page.getByRole('button', { name: 'Yellow', exact: true }).click()
  await tiles.nth(4).click()
  await findGuesses.click()
  await expect(notification).toContainText('NOT POSSIBLE')
  await expect(page.getByRole('button', { name: 'Copy result' })).toHaveCount(0)
})

test('Wordoodle lets the user type over a rejected answer', async ({ page }) => {
  await page.goto('wordoodle/')
  const answer = page.getByRole('combobox', { name: 'Wordle answer' })
  await answer.fill('QZXQX')
  await page.getByRole('button', { name: 'Find guesses' }).click()
  await expect(answer).toHaveAccessibleDescription(/isn’t in the Wordleverse dictionary/)
  await expect(answer).toBeFocused()
  await page.keyboard.type('SLATE')
  await expect(answer).toHaveValue('SLATE')
  await page.getByRole('button', { name: 'Find guesses' }).click()
  await expect(page.getByRole('button', { name: 'Copy result' })).toBeVisible()
})

test('the home page and tools fit a narrow viewport with enlarged text', async ({ page }) => {
  const width = 320
  await page.setViewportSize({ width, height: 720 })
  for (const path of ['./', 'wordoodle/', 'solver/', 'play/']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.addStyleTag({ content: ':root { font-size: 200%; }' })
    await page.evaluate(() => document.fonts.ready)
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      overflowingLabels: [...document.querySelectorAll<HTMLElement>('h1, button')]
        .filter((element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1)
        .map((element) => element.textContent?.trim()),
    }))
    expect(layout, path).toEqual({ width, overflowingLabels: [] })
  }
})

test('Solver fills multiple tiles from one text input', async ({ page }) => {
  await page.goto('solver/')
  const letters = page.getByRole('group', { name: 'Letters for guess 1' }).getByRole('textbox')
  await letters.nth(0).click()
  await page.keyboard.insertText('C4R')
  await expect(letters.nth(0)).toHaveValue('C')
  await expect(letters.nth(1)).toHaveValue('R')
  await expect(letters.nth(2)).toBeFocused()

  await page.keyboard.insertText('SLATE')
  const colors = page.getByRole('group', { name: 'Colors for guess 1' }).getByRole('button')
  await expect(colors).toHaveText(['S', 'L', 'A', 'T', 'E'])
  await expect(colors.first()).toBeFocused()
})

test('Solver opens the rejected guess for letter editing', async ({ page }) => {
  await page.goto('solver/')
  await enterGuess(page, 1, 'CRANE')
  await page.getByRole('button', { name: 'Add row' }).click()
  await enterGuess(page, 2, 'QZXQX')
  await page.getByRole('button', { name: 'Find possible answers' }).click()

  const letters = page.getByRole('group', { name: 'Letters for guess 2' }).getByRole('textbox')
  await expect(letters.first()).toHaveAccessibleDescription(/isn’t in the Wordleverse dictionary/)
  await expect(letters.first()).toBeFocused()
  await page.keyboard.type('SLATE')
  for (const [column, letter] of [...'SLATE'].entries()) {
    await expect(letters.nth(column)).toHaveValue(letter)
  }
  await expect(page.getByRole('group', { name: 'Colors for guess 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set colors for guess 2' })).toBeVisible()
})

test('Solver removes an extra row without changing the solved row when Enter is held', async ({ page }) => {
  await page.goto('solver/')
  await enterGuess(page, 1, 'CRANE')
  const colors = page.getByRole('group', { name: 'Colors for guess 1' }).getByRole('button')
  for (let column = 0; column < 5; column++) {
    await colors.nth(column).click()
    await colors.nth(column).click()
  }
  await page.getByRole('button', { name: 'Add row' }).click()
  const solve = page.getByRole('button', { name: 'Find possible answers' })
  await solve.click()

  const remove = page.getByRole('button', { name: 'Remove guess 2' })
  await expect(remove).toHaveAccessibleDescription('Wordle ends on guess 1. Remove the rows after it.')
  await expect(remove).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(page.getByRole('group', { name: 'Guess 2', exact: true })).toHaveCount(0)
  await expect(colors.first()).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(colors.first()).toHaveAttribute('data-tone', 'green')
  await page.keyboard.up('Enter')

  await solve.click()
  await expect(page.getByRole('list', { name: 'Matching answers' }).getByRole('listitem')).toHaveText(['CRANE'])
})

test('Solver recommends a guess and points to the row that eliminates the candidates', async ({ page }) => {
  await page.route(dictionaryAsset, (route) =>
    route.fulfill({ json: ['blame', 'bakes', 'lakes', 'makes', 'wakes', 'crane'] }),
  )
  await page.goto('solver/')
  await enterGuess(page, 1, 'CRANE')

  const colors = page.getByRole('group', { name: 'Colors for guess 1', exact: true }).getByRole('button')
  await colors.nth(2).click()
  await colors.nth(4).click()
  const solve = page.getByRole('button', { name: 'Find possible answers' })
  const engine = waitForEngine(page)
  await solve.click()
  await engine
  await expect(page.getByRole('img', { name: 'BLAME' })).toBeVisible()
  await expect(page.getByText('This is the best guess for narrowing down your options.')).toBeVisible()
  await expect(page.getByText(/left on average/i)).toHaveCount(0)

  await page.getByRole('button', { name: 'Add row' }).click()
  await enterGuess(page, 2, 'CRANE')
  await page.getByRole('button', { name: 'Edit letters for guess 2' }).click()
  await solve.click()
  await expect(page.locator('.solve-notification')).toContainText('Guess 2')
  await expect(page.getByRole('group', { name: 'Guess 2', exact: true }))
    .toHaveAccessibleDescription('Guess 2 leaves no matches. Check its colors and earlier guesses.')
  const conflictingTiles = page.getByRole('group', { name: 'Colors for guess 2' }).getByRole('button')
  await conflictingTiles.nth(2).click()
  await expect(conflictingTiles.nth(2)).toHaveAttribute('data-tone', 'yellow')
})

test('Solver focuses the first newly shown answer when its final page opens', async ({ page }) => {
  await page.goto('solver/')
  await enterGuess(page, 1, 'CRANE')
  const colors = page.getByRole('group', { name: 'Colors for guess 1' }).getByRole('button')
  await colors.nth(0).click()
  await colors.nth(2).click()
  await page.getByRole('button', { name: 'Find possible answers' }).click()

  const answers = page.getByRole('list', { name: 'Matching answers' }).getByRole('listitem')
  await expect(answers).toHaveCount(48)
  const showMore = page.getByRole('button', { name: 'Show 47 more' })
  await showMore.focus()
  await page.keyboard.press('Enter')
  await expect(answers).toHaveCount(95)
  await expect(answers.nth(48)).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Showing 95 of 95 matches.' })).toHaveCount(1)
})

const requiredAssets = [
  { name: 'dictionary', pattern: dictionaryAsset },
  { name: 'WebAssembly module', pattern: wasmAsset },
]

for (const { name, pattern } of requiredAssets) {
  test(`Play Wordle can retry a stalled ${name} download`, async ({ page }) => {
    await page.clock.install()
    await page.route(pattern, () => {
      // leave the first request pending for the browser to abort
    }, { times: 1 })
    const pending = page.waitForRequest(pattern)
    await page.goto('play/')
    await pending
    await expect(page.getByText('Getting the puzzle ready…')).toBeVisible()

    await page.clock.fastForward(15_000)
    await expect(page.getByText('Couldn’t load the game.')).toBeVisible()
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeEnabled()
  })
}

test('Play Wordle warns when progress fails to save and clears the warning after saving', async ({ page }) => {
  await page.route(dictionaryAsset, (route) => route.fulfill({ json: ['apple'] }))
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'wordleverse.play' && sessionStorage.getItem('test:fail-save')) {
        throw new DOMException('Storage is full.', 'QuotaExceededError')
      }
      setItem.call(this, key, value)
    }
  })
  await page.clock.install()
  await page.goto('play/')
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeEnabled()
  await page.evaluate(() => sessionStorage.setItem('test:fail-save', 'yes'))
  await page.keyboard.type('APPLE')
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog')
  const warning = 'Progress couldn’t be saved. Reloading may lose it.'
  const savedWins = () => page.evaluate(() => JSON.parse(localStorage.getItem('wordleverse.play') ?? '{}').stats.wins)
  await expect(dialog.getByRole('heading', { name: 'You won!' })).toBeVisible()
  await expect(dialog).toHaveAccessibleDescription(warning)
  expect(await savedWins()).toBe(0)

  await page.clock.fastForward(1500)
  await dialog.getByRole('button', { name: 'Close statistics' }).click()
  await expect(page.getByRole('status')).toContainText(warning)
  await page.evaluate(() => sessionStorage.removeItem('test:fail-save'))
  await page.getByRole('button', { name: 'New game', exact: true }).click()
  await expect(page.getByText(warning)).toHaveCount(0)
  expect(await savedWins()).toBe(1)
})

test('Play Wordle focuses New game after a sixth-guess win and waits for a fresh Enter press', async ({ page }) => {
  await seedPlayRound(page, 5)
  await page.clock.install({ time: new Date('2026-01-01T08:00:00Z') })
  const engine = waitForEngine(page)
  await page.goto('play/')
  await engine
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeEnabled()
  await page.clock.pauseAt(new Date('2026-01-01T08:01:00Z'))
  await page.keyboard.type('APPLE')
  await page.keyboard.down('Enter')

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'You won!' })).toBeVisible()
  await expect(dialog.getByText('Solved in 6 of 6 guesses.')).toBeVisible()
  const close = dialog.getByRole('button', { name: 'Close statistics' })
  const newGame = dialog.getByRole('button', { name: 'New game' })
  await expect(close).toHaveCount(0)
  await expect(newGame).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()

  await page.clock.runFor(1499)
  await expect(close).toHaveCount(0)
  await expect(newGame).toBeDisabled()
  await page.clock.runFor(1)
  await expect(close).toBeVisible()
  await expect(newGame).toBeEnabled()
  await expect(newGame).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(dialog).toBeVisible()
  await expect(newGame).toBeFocused()
  await page.keyboard.up('Enter')
  const stats = await page.evaluate(() => JSON.parse(localStorage.getItem('wordleverse.play') ?? '{}').stats)
  expect(stats).toMatchObject({ played: 1, wins: 1, distribution: [0, 0, 0, 0, 0, 1] })
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeEnabled()
})

test('holding Enter on Close leaves the finished round in place', async ({ page }) => {
  await seedPlayRound(page, 0)
  await page.clock.install()
  await page.goto('play/')
  const enter = page.getByRole('button', { name: 'Enter', exact: true })
  await expect(enter).toBeEnabled()
  await page.keyboard.type('APPLE')
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.clock.fastForward(1500)
  await dialog.getByRole('button', { name: 'Close statistics' }).focus()
  await page.keyboard.down('Enter')
  await expect(dialog).toHaveCount(0)

  const newGame = page.getByRole('button', { name: 'New game', exact: true })
  await expect(newGame).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(newGame).toBeFocused()
  await page.keyboard.up('Enter')

  await page.keyboard.press('Enter')
  await expect(enter).toBeEnabled()
})

test('Play Wordle distinguishes absent letters from unused keys in forced colors', async ({ page }) => {
  await seedPlayRound(page, 0)
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('play/')
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeEnabled()
  await page.keyboard.type('BRISK')
  await page.keyboard.press('Enter')

  const keyboard = page.getByRole('group', { name: 'On-screen keyboard' })
  const absent = keyboard.getByRole('button', { name: 'B, absent', exact: true })
  const unused = keyboard.getByRole('button', { name: 'G', exact: true })
  await expect(absent).toHaveCSS('border-top-style', 'dashed')
  await expect(unused).toHaveCSS('border-top-style', 'solid')
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(absent).toHaveCSS('border-top-style', 'solid')
})
