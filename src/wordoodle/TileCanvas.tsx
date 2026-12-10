import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { TILE_STYLE, WORD_LENGTH } from '../shared/wordle'
import { nextTileIndex } from './canvas'
import type { Canvas } from './canvas'

type TileCanvasProps = {
  canvas: Canvas
  result?: { requestId: number; guesses: readonly (string | null)[] }
  onPaint: (row: number, column: number) => void
}

export function TileCanvas({ canvas, result, onPaint }: TileCanvasProps) {
  const [focusedTile, setFocusedTile] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const playedRows = result?.guesses.length ?? canvas.length
  const solvedEarly = playedRows < canvas.length

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    const destination = nextTileIndex(event.key, row, column)
    if (destination === null) return
    event.preventDefault()
    grid.current?.querySelector<HTMLButtonElement>(`[data-tile-index="${destination}"]`)?.focus()
  }

  return (
    <section className="canvas" aria-labelledby="canvas-title">
      <h2 id="canvas-title">Canvas</h2>
      <p className="sr-only" id="grid-help">
        Use arrow keys to move and Space or Enter to paint.
      </p>
      <p className="canvas-note" id="canvas-note" role="status">
        {solvedEarly && `Wordle ends on row ${playedRows}. Later rows are left out.`}
      </p>
      <div
        className="tile-grid"
        ref={grid}
        role="grid"
        aria-labelledby="canvas-title"
        aria-describedby={solvedEarly ? 'grid-help paint-hint canvas-note' : 'grid-help paint-hint'}
      >
        {canvas.map((row, rowIndex) => {
          const guess = result?.guesses[rowIndex]
          const unmatched = guess === null
          const afterSolve = rowIndex >= playedRows
          const rowLabel = `Row ${rowIndex + 1}`
          const rowStatus = afterSolve ? 'not played' : unmatched ? 'no match' : guess
          return (
            <div
              key={rowIndex}
              className="tile-row"
              role="row"
              aria-label={rowStatus ? `${rowLabel}, ${rowStatus}` : rowLabel}
              data-unmatched={unmatched}
              data-after-solve={afterSolve || undefined}
            >
              {row.map((color, columnIndex) => {
                const { label, tone } = TILE_STYLE[color]
                const letter = guess?.[columnIndex]?.toUpperCase()
                const index = rowIndex * WORD_LENGTH + columnIndex
                return (
                  <div key={columnIndex} role="gridcell">
                    <button
                      className="tile"
                      type="button"
                      data-tone={tone}
                      data-tile-index={index}
                      data-letter={letter}
                      aria-label={`${rowLabel}, column ${columnIndex + 1}, ${label}${letter ? `, letter ${letter}` : ''}`}
                      tabIndex={focusedTile === index ? 0 : -1}
                      onFocus={() => setFocusedTile(index)}
                      onClick={() => onPaint(rowIndex, columnIndex)}
                      onKeyDown={(event) => moveFocus(event, rowIndex, columnIndex)}
                    >
                      {letter && (
                        <span
                          key={result?.requestId}
                          className="guess-letter"
                          style={{ animationDelay: `${rowIndex * 45 + columnIndex * 20}ms` }}
                        >
                          {letter}
                        </span>
                      )}
                    </button>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
