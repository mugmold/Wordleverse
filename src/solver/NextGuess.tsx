import { useEffect, useState } from 'react'
import { LoadingIndicator } from '../shared/LoadingIndicator'
import type { NextGuessMode } from '../shared/wordleWasm'

export function NextGuess({ answers, mode }: { answers: readonly string[]; mode: NextGuessMode }) {
  const [word, setWord] = useState<string | null>()
  const onlyAnswer = answers.length === 1

  useEffect(() => {
    let worker: Worker | undefined
    let cancelled = false

    function finish(result: string | null) {
      worker?.terminate()
      if (!cancelled) setWord(result)
    }

    void Promise.resolve().then(() => {
      if (cancelled) return
      worker = new Worker(new URL('./nextGuess.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<string | null>) => finish(event.data)
      worker.onerror = () => finish(null)
      worker.onmessageerror = () => finish(null)
      worker.postMessage({ answers, mode })
    }).catch(() => finish(null))

    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [answers, mode])

  return (
    <section className="next-guess" aria-labelledby="next-guess-title">
      <h3 id="next-guess-title">Suggested next guess</h3>
      <div className="next-guess-result" role="status">
        {word ? (
          <>
            <div className="next-guess-tiles" aria-label={word.toUpperCase()} role="img">
              {Array.from(word.toUpperCase(), (letter, index) => <span key={index} aria-hidden="true">{letter}</span>)}
            </div>
            {onlyAnswer ? (
              <p>Only one answer fits your rows.</p>
            ) : mode === 'final' ? (
              <p>One guess left. This could be the answer.</p>
            ) : (
              <p>This is the best guess for narrowing down your options.</p>
            )}
          </>
        ) : word === null ? (
          <p>The suggestion couldn’t load. Your matches are below.</p>
        ) : (
          <LoadingIndicator>Comparing guesses…</LoadingIndicator>
        )}
      </div>
    </section>
  )
}
