import type { GridCell, Omino, Position } from '../types.ts'
import { coversCell, fitsBoard, shiftLetter } from './engine.ts'

export function parseWordList(content: string): Set<string> {
  const words = new Set<string>()
  for (const line of content.split(/\r?\n/)) {
    const word = line.trim().split(/[/\s]/, 1)[0].toUpperCase()
    if (/^[A-Z]{5}$/.test(word)) words.add(word)
  }
  return words
}

export function getBoardCoverage(
  baseBoard: GridCell[],
  ominoes: Omino[],
  preview?: { ominoId: string; anchor?: Position },
): Omino[][] {
  const displayedOminoes = preview
    ? ominoes.map((omino) => omino.id === preview.ominoId
      ? { ...omino, boardPosition: preview.anchor }
      : omino)
    : ominoes
  return baseBoard.map((cell) => displayedOminoes.filter((omino) => coversCell(omino, cell)))
}

export function getBoardShifts(
  baseBoard: GridCell[],
  ominoes: Omino[],
  preview?: { ominoId: string; anchor?: Position },
): (number | null)[] {
  return getBoardCoverage(baseBoard, ominoes, preview).map((covering) =>
    covering.length ? covering.reduce((sum, omino) => sum + omino.modifier, 0) : null,
  )
}

export function getBoardModifiers(
  baseBoard: GridCell[],
  ominoes: Omino[],
  preview?: { ominoId: string; anchor?: Position },
): number[] {
  const shifts = getBoardShifts(baseBoard, ominoes, preview)
  return baseBoard.map((cell, index) => cell.isBlackSquare ? 0 : shifts[index] ?? 0)
}

export function getCurrentBoardView(
  baseBoard: GridCell[],
  ominoes: Omino[],
  preview?: { ominoId: string; anchor?: Position },
): GridCell[] {
  const modifiers = getBoardModifiers(baseBoard, ominoes, preview)
  return baseBoard.map((cell, index) => ({
    ...cell,
    baseLetter: shiftLetter(cell.baseLetter, modifiers[index]),
  }))
}

export function extractWords(boardView: GridCell[]): string[] {
  const cells = new Map(boardView.map((cell) => [`${cell.x},${cell.y}`, cell]))
  const letterAt = (x: number, y: number) => {
    const cell = cells.get(`${x},${y}`)
    if (!cell || cell.isBlackSquare || !/^[A-Z]$/.test(cell.baseLetter)) {
      throw new Error(`Invalid word cell at (${x}, ${y})`)
    }
    return cell.baseLetter
  }
  const lines = [0, 2, 4]

  return [
    ...lines.map((y) => Array.from({ length: 5 }, (_, x) => letterAt(x, y)).join('')),
    ...lines.map((x) => Array.from({ length: 5 }, (_, y) => letterAt(x, y)).join('')),
  ]
}

export type WordStatus = 'hidden' | 'inactive' | 'valid' | 'modified' | 'invalid'

export function getWordStatuses(
  baseBoard: GridCell[],
  ominoes: Omino[],
  dictionary: Set<string>,
  preview?: { ominoId: string; anchor?: Position },
  liveIndicators = true,
): WordStatus[] {
  if (!liveIndicators && (preview || ominoes.some((omino) => !omino.isLocked && omino.boardPosition))) {
    return Array<WordStatus>(6).fill('hidden')
  }
  const originalWords = extractWords(baseBoard)
  const words = extractWords(getCurrentBoardView(baseBoard, ominoes, preview))
  const allPlaced = !preview && ominoes.length > 0 && ominoes.every((omino) =>
    omino.boardPosition !== undefined && fitsBoard(omino, omino.boardPosition),
  )

  return words.map((word, index) => {
    if (dictionary.has(word)) return 'valid'
    if (allPlaced) return 'invalid'
    return word !== originalWords[index] ? 'modified' : 'inactive'
  })
}

export function isWinningBoard(
  baseBoard: GridCell[],
  ominoes: Omino[],
  dictionary: Set<string>,
): boolean {
  if (
    ominoes.length === 0 ||
    !ominoes.every(
      (omino) => omino.isLocked && omino.boardPosition && fitsBoard(omino, omino.boardPosition),
    )
  ) {
    return false
  }

  return extractWords(getCurrentBoardView(baseBoard, ominoes)).every((word) =>
    dictionary.has(word),
  )
}
