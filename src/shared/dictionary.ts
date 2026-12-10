import { fetchAsset } from './fetchAsset'
import { WORD_PATTERN } from './wordle'
import wordsUrl from './words.json?url&no-inline'

let wordList: Promise<readonly string[]> | undefined

async function readWords(response: Response): Promise<readonly string[] | null> {
  let words: unknown
  try {
    words = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }

  return Array.isArray(words) && words.length > 0 && words.every(
    (word): word is string => typeof word === 'string' && WORD_PATTERN.test(word),
  ) ? words : null
}

async function fetchWords(): Promise<readonly string[]> {
  const cache = import.meta.env.DEV ? 'default' : 'force-cache'
  const words = await fetchAsset(wordsUrl, readWords, cache)
  if (words) return words

  const reloaded = await fetchAsset(wordsUrl, readWords, 'reload')
  if (!reloaded) throw new Error('The word list is invalid.')
  return reloaded
}

export function loadWords() {
  wordList ??= fetchWords().catch((error: unknown) => {
    wordList = undefined
    throw error
  })
  return wordList
}
