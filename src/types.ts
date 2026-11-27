export type Position = { x: number; y: number }

export interface Omino {
  id: string
  modifier: number
  colorClass: string
  cells: Position[]
  isLocked: boolean
  boardPosition?: Position
}

export interface GridCell {
  id: string
  x: number
  y: number
  baseLetter: string
  isBlackSquare: boolean
}

export interface Puzzle {
  date: string
  version: number
  board: GridCell[]
  ominoes: Omino[]
  answers: string[]
}
