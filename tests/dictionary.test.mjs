import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/shared/dictionary.ts'])
after(app.close)
const [{ loadWords }] = app.modules

test('the dictionary retries failures and shares one successful download', async (t) => {
  const words = ['apple', 'crane', 'plume']
  const responses = [
    new Response(null, { status: 503 }),
    Response.json([]),
    Response.json(['apple', 'PLEA5']),
    Response.json(['apple', 12]),
    Response.json(words),
  ]
  const fetchWords = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, '/words.json')
    return responses.shift()
  })

  await assert.rejects(loadWords(), /could not download/i)
  for (let attempt = 0; attempt < 3; attempt++) {
    await assert.rejects(loadWords(), /word list is invalid/i)
  }

  const pending = loadWords()
  assert.equal(loadWords(), pending)
  assert.deepEqual(await pending, words)
  assert.equal(loadWords(), pending)
  assert.equal(fetchWords.mock.callCount(), 5)
})
