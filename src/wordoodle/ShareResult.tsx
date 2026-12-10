import { useRef, useState } from 'react'
import type { Canvas } from './canvas'
import { formatWordoodleShare } from './shareText'

type ShareResultProps = {
  answer: string
  canvas: Canvas
  guesses: readonly string[]
}

export function ShareResult({ answer, canvas, guesses }: ShareResultProps) {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
  const preview = useRef<HTMLDetailsElement>(null)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const url = new URL(window.location.pathname, window.location.origin).href
  const text = formatWordoodleShare(answer, canvas, guesses, url)

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('failed')
      if (preview.current) preview.current.open = true
      textArea.current?.focus()
      textArea.current?.select()
    }
  }

  return (
    <section className="wordoodle-share" aria-labelledby="share-title">
      <div className="share-heading">
        <div>
          <h2 id="share-title">Share your Wordoodle</h2>
          <p>Includes the answer and guesses.</p>
        </div>
        <button className="text-button outline-button share-copy" type="button" onClick={copyResult}>
          <span className="copy-icon" aria-hidden="true" />
          Copy result
        </button>
      </div>
      <details ref={preview}>
        <summary>Preview share text</summary>
        <textarea ref={textArea} aria-label="Wordoodle share text" value={text} readOnly rows={text.split('\n').length} />
      </details>
      <p className="share-status" role="status">
        {copyStatus === 'copied' && 'Copied to clipboard.'}
        {copyStatus === 'failed' && 'Copy the selected text to share it.'}
      </p>
    </section>
  )
}
