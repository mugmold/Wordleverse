import { WORD_PATTERN } from './wordle'

let wordList: Promise<readonly string[]> | undefined

async function fetchWords(): Promise<readonly string[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}words.json`)
  if (!response.ok) {
    throw new Error('Could not download the word list.')
  }

  const words: unknown = await response.json()
  if (!Array.isArray(words) || !words.length || !words.every(
    (word): word is string => typeof word === 'string' && WORD_PATTERN.test(word),
  )) {
    throw new Error('The word list is invalid.')
  }

  return words
}

export function loadWords() {
  wordList ??= fetchWords().catch((error: unknown) => {
    wordList = undefined
    throw error
  })
  return wordList
}
