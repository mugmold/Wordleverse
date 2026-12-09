import { useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import { loadWords } from '../shared/dictionary'
import { WORD_LENGTH, normalizeWordInput } from '../shared/wordle'
import { findPrefixMatches } from './suggestions'

type AnswerSearchProps = {
  value: string
  error?: string
  inputRef: RefObject<HTMLInputElement | null>
  onChange: (value: string) => void
}

type WordList =
  | { state: 'loading' }
  | { state: 'ready'; words: readonly string[] }
  | { state: 'failed' }

export function AnswerSearch({ value, error, inputRef, onChange }: AnswerSearchProps) {
  const [wordList, setWordList] = useState<WordList>()
  const [suggestionsRequested, setSuggestionsRequested] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const prefix = value.toLowerCase()
  const matches = prefix && wordList?.state === 'ready'
    ? findPrefixMatches(wordList.words, prefix)
    : []
  const showSuggestions = suggestionsRequested && Boolean(prefix) && !error
  const isOpen = showSuggestions && matches.length > 0 && prefix.length < WORD_LENGTH
  const activeWord = isOpen ? matches[activeIndex] : undefined

  function requestSuggestions() {
    setSuggestionsRequested(true)
    if (wordList?.state === 'loading' || wordList?.state === 'ready') return

    setWordList({ state: 'loading' })
    void loadWords().then(
      (words) => setWordList({ state: 'ready', words }),
      () => setWordList({ state: 'failed' }),
    )
  }

  function hideSuggestions() {
    setSuggestionsRequested(false)
    setActiveIndex(-1)
  }

  function selectWord(word: string) {
    onChange(word.toUpperCase())
    hideSuggestions()
  }

  function navigateSuggestions(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return

    if (event.key === 'Escape' && showSuggestions) {
      event.preventDefault()
      hideSuggestions()
      return
    }

    if (event.key === 'Enter' && activeWord) {
      event.preventDefault()
      selectWord(activeWord)
      return
    }

    const isArrowKey = event.key === 'ArrowDown' || event.key === 'ArrowUp'
    if (!isArrowKey || !matches.length || prefix.length === WORD_LENGTH) return

    event.preventDefault()
    setSuggestionsRequested(true)
    const direction = event.key === 'ArrowDown' ? 1 : -1
    if (!isOpen || activeIndex < 0) {
      setActiveIndex(direction === 1 ? 0 : matches.length - 1)
    } else {
      setActiveIndex((activeIndex + direction + matches.length) % matches.length)
    }
  }

  return (
    <div className="answer-field">
      <label htmlFor="answer">Wordle answer</label>
      <div className="answer-search">
        <span className="search-icon" aria-hidden="true" />
        <input
          id="answer"
          name="answer"
          ref={inputRef}
          value={value}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? 'answer-suggestions' : undefined}
          aria-activedescendant={activeWord ? `answer-suggestion-${activeWord}` : undefined}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? 'answer-error' : undefined}
          placeholder="Search five-letter words"
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="search"
          spellCheck={false}
          required
          onChange={(event) => {
            onChange(normalizeWordInput(event.currentTarget.value))
            setActiveIndex(-1)
            requestSuggestions()
          }}
          onFocus={requestSuggestions}
          onBlur={hideSuggestions}
          onKeyDown={navigateSuggestions}
        />
        {isOpen && (
          <ul className="word-suggestions" id="answer-suggestions" role="listbox" aria-label="Matching words">
            {matches.map((word, index) => (
              <li
                key={word}
                id={`answer-suggestion-${word}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectWord(word)}
              >
                {word.toUpperCase()}
              </li>
            ))}
          </ul>
        )}
        {showSuggestions && !matches.length && (
          <p className="word-suggestions search-message" role="status">
            {wordList?.state === 'loading' && <LoadingIndicator>Loading words…</LoadingIndicator>}
            {wordList?.state === 'failed' && 'Couldn’t load suggestions.'}
            {wordList?.state === 'ready' && 'No matching words.'}
          </p>
        )}
      </div>
      {error && <p className="error" id="answer-error" role="alert">{error}</p>}
    </div>
  )
}
