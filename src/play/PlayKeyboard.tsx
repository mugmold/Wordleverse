import { TILE_STYLE } from '../shared/wordle'
import { feedbackLabels, keyboardColors } from './feedback'
import type { PlayedGuess } from './playState'

type PlayKeyboardProps = {
  guesses?: readonly PlayedGuess[]
  disabled: boolean
  onKeyPress: (key: string) => void
}

const keyRows = [
  [...'QWERTYUIOP'],
  [...'ASDFGHJKL'],
  ['Enter', ...'ZXCVBNM', 'Backspace'],
]

export function PlayKeyboard({ guesses = [], disabled, onKeyPress }: PlayKeyboardProps) {
  const colors = keyboardColors(guesses)
  return (
    <div className="play-keyboard" role="group" aria-label="On-screen keyboard">
      {keyRows.map((keys) => (
        <div className="play-key-row" key={keys[0]}>
          {keys.map((key) => {
            const special = key.length > 1
            const backspace = key === 'Backspace'
            const color = colors[key]
            const label = backspace ? 'Del, backspace' : color === undefined ? key : `${key}, ${feedbackLabels[color]}`
            return (
              <button
                className={special ? 'play-key play-key-special' : 'play-key'}
                key={key}
                type="button"
                data-key-action={special ? key.toLowerCase() : undefined}
                data-tone={color === undefined ? undefined : TILE_STYLE[color].tone}
                aria-label={label}
                disabled={disabled}
                onClick={(event) => {
                  onKeyPress(key)
                  if (event.detail > 0) event.currentTarget.blur()
                }}
              >
                {backspace ? 'Del' : key}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
