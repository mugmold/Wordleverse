export const WORD_LENGTH = 5
export const ROW_COUNT = 6
export const WORD_PATTERN = /^[a-z]{5}$/

export function normalizeWordInput(value: string) {
  return value.replace(/[^a-z]/gi, '').slice(0, WORD_LENGTH).toUpperCase()
}

export const TILE = { gray: 0, yellow: 1, green: 2 } as const
export type Tile = (typeof TILE)[keyof typeof TILE]
export type RowPattern = readonly Tile[]

export const TILE_STYLE = {
  [TILE.gray]: { label: 'Gray', tone: 'gray' },
  [TILE.yellow]: { label: 'Yellow', tone: 'yellow' },
  [TILE.green]: { label: 'Green', tone: 'green' },
} satisfies Record<Tile, { label: string; tone: string }>
