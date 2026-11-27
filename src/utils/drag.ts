import type { GridCell, Omino, Position } from '../types'

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface DragGeometry {
  grabbed: Position
  offset: Position
  width: number
  height: number
}

export interface OutlineEdges {
  top: boolean
  right: boolean
  bottom: boolean
  left: boolean
}

export function getDragGeometry(
  omino: Omino,
  grabbed: Position,
  pointer: Position,
  source: Rect,
  sourceCell: Rect,
  boardCell: Rect,
  gap: Position,
): DragGeometry {
  const columns = Math.max(...omino.cells.map((cell) => cell.x)) + 1
  const rows = Math.max(...omino.cells.map((cell) => cell.y)) + 1
  const cellOffsetX = (pointer.x - sourceCell.left) / sourceCell.width
  const cellOffsetY = (pointer.y - sourceCell.top) / sourceCell.height

  return {
    grabbed,
    offset: {
      x: pointer.x - source.left - grabbed.x * (boardCell.width + gap.x) - cellOffsetX * boardCell.width,
      y: pointer.y - source.top - grabbed.y * (boardCell.height + gap.y) - cellOffsetY * boardCell.height,
    },
    width: columns * boardCell.width + (columns - 1) * gap.x,
    height: rows * boardCell.height + (rows - 1) * gap.y,
  }
}

export function getDropAnchor(target: Position, grabbed: Position): Position {
  return { x: target.x - grabbed.x, y: target.y - grabbed.y }
}

export function getPreviewOutlines(
  board: GridCell[],
  omino: Omino | undefined,
  anchor: Position | undefined,
): (OutlineEdges | null)[] {
  if (!omino || !anchor) return board.map(() => null)

  const key = (x: number, y: number) => `${x},${y}`
  const footprint = new Set(omino.cells.map(({ x, y }) => key(anchor.x + x, anchor.y + y)))
  const covered = new Set(board.filter(({ x, y }) => footprint.has(key(x, y)))
    .map(({ x, y }) => key(x, y)))

  return board.map(({ x, y }) => covered.has(key(x, y)) ? {
    top: !covered.has(key(x, y - 1)),
    right: !covered.has(key(x + 1, y)),
    bottom: !covered.has(key(x, y + 1)),
    left: !covered.has(key(x - 1, y)),
  } : null)
}
