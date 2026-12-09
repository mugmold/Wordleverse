import { ROW_COUNT, TILE, WORD_LENGTH } from '../shared/wordle'
import type { RowPattern, Tile } from '../shared/wordle'

export type Canvas = readonly RowPattern[]

export const PALETTE = [TILE.green, TILE.yellow, TILE.gray]

export function blankCanvas(): Canvas {
  return Array.from({ length: ROW_COUNT }, () => Array<Tile>(WORD_LENGTH).fill(TILE.gray))
}

export function paintTile(canvas: Canvas, row: number, column: number, paint: Tile): Canvas {
  const current = canvas[row][column]
  const next = current === paint ? TILE.gray : paint
  if (current === next) return canvas

  return canvas.map((line, rowIndex) => rowIndex === row
    ? line.map((color, columnIndex) => columnIndex === column ? next : color)
    : line)
}

export function nextTileIndex(key: string, row: number, column: number) {
  switch (key) {
    case 'ArrowUp': return Math.max(0, row - 1) * WORD_LENGTH + column
    case 'ArrowDown': return Math.min(ROW_COUNT - 1, row + 1) * WORD_LENGTH + column
    case 'ArrowLeft': return row * WORD_LENGTH + Math.max(0, column - 1)
    case 'ArrowRight': return row * WORD_LENGTH + Math.min(WORD_LENGTH - 1, column + 1)
    case 'Home': return row * WORD_LENGTH
    case 'End': return row * WORD_LENGTH + WORD_LENGTH - 1
    default: return null
  }
}

const { gray, yellow, green } = TILE

export const EXAMPLE = {
  answer: 'SLATE',
  canvas: [
    [gray, green, gray, green, gray],
    [green, yellow, green, yellow, green],
    [yellow, yellow, green, yellow, yellow],
    [gray, yellow, yellow, green, gray],
    [gray, gray, green, gray, gray],
    [gray, gray, gray, gray, gray],
  ] satisfies Canvas,
}
