import { suggestNextGuess } from '../shared/wordleWasm'
import type { NextGuessMode } from '../shared/wordleWasm'

self.addEventListener('message', (event: MessageEvent<{ answers: readonly string[]; mode: NextGuessMode }>) => {
  const { answers, mode } = event.data
  void suggestNextGuess(answers, mode).then(
    (word) => self.postMessage(word),
    () => self.postMessage(null),
  )
})
