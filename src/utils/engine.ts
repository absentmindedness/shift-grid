import type { Omino, Position } from '../types.ts'

export function shiftLetter(base: string, modifier: number): string {
  const shift = ((modifier % 26) + 26) % 26

  return Array.from(base, (character) => {
    const code = character.charCodeAt(0)
    const isUppercase = code >= 65 && code <= 90
    const isLowercase = code >= 97 && code <= 122

    if (!isUppercase && !isLowercase) {
      return character
    }

    const alphabetStart = isUppercase ? 65 : 97
    return String.fromCharCode(alphabetStart + ((code - alphabetStart + shift) % 26))
  }).join('')
}

export function fitsBoard(omino: Omino, anchor: Position): boolean {
  return omino.cells.every(({ x, y }) => {
    const boardX = anchor.x + x
    const boardY = anchor.y + y
    return boardX >= 0 && boardX < 5 && boardY >= 0 && boardY < 5
  })
}

export function coversCell(omino: Omino, position: Position): boolean {
  const anchor = omino.boardPosition
  return (
    anchor !== undefined &&
    omino.cells.some(
      ({ x, y }) => anchor.x + x === position.x && anchor.y + y === position.y,
    )
  )
}

export function recallOmino(ominoes: Omino[], ominoId: string): Omino[] {
  const omino = ominoes.find((piece) => piece.id === ominoId)
  if (!omino || omino.isLocked || !omino.boardPosition) {
    throw new Error(`Cannot recall an omino that is not floating on the board: ${ominoId}`)
  }
  return ominoes.map((piece) =>
    piece.id === ominoId ? { ...piece, boardPosition: undefined } : piece,
  )
}

export function undoLastLock(
  ominoes: Omino[],
  lockedSequence: string[],
): { ominoes: Omino[]; lockedSequence: string[] } | null {
  if (lockedSequence.length === 0) return null

  const ominoId = lockedSequence[lockedSequence.length - 1]
  if (!ominoes.some((omino) => omino.id === ominoId && omino.isLocked)) {
    console.error('Unable to undo missing or unlocked omino:', ominoId)
    return null
  }
  return {
    ominoes: ominoes.map((omino) =>
      omino.id === ominoId
        ? { ...omino, isLocked: false, boardPosition: undefined }
        : omino,
    ),
    lockedSequence: lockedSequence.slice(0, -1),
  }
}
