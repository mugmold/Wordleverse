import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { loadSource } from './helpers/loadSource.mjs'

const app = await loadSource(['/shared/dictionary.ts'])
after(app.close)
const [{ loadWords }] = app.modules

test('the dictionary bypasses the cache once for invalid data and shares a successful download', async (t) => {
  const words = ['apple', 'crane', 'plume']
  const requests = [
    ['default', new Response(null, { status: 503 })],
    ['default', Response.json([])],
    ['reload', Response.json([])],
    ['default', Response.json(['apple', 'PLEA5'])],
    ['reload', Response.json(['apple', 'PLEA5'])],
    ['default', Response.json(['apple', 12])],
    ['reload', Response.json(['apple', 12])],
    ['default', new Response('{')],
    ['reload', Response.json(words)],
  ]
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url, 'https://wordleverse.test').pathname, '/shared/words.json')
    const [cache, response] = requests.shift()
    assert.equal(options.cache, cache)
    return response
  })

  await assert.rejects(loadWords(), /could not download/i)
  for (let attempt = 0; attempt < 3; attempt++) {
    await assert.rejects(loadWords(), /word list is invalid/i)
  }

  const pending = loadWords()
  assert.equal(loadWords(), pending)
  assert.deepEqual(await pending, words)
  assert.equal(loadWords(), pending)
  assert.deepEqual(requests, [])
})
