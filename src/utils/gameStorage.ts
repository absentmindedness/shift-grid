import { DAILY_HISTORY_SYMBOLS } from './shareResult.ts'
import { fitsBoard } from './engine.ts'
import type { Omino, Position, Puzzle } from '../types.ts'

export const RUSH_BEST_KEY = 'enshiftification_rush_best_score'

export type DailySavedState = {
  solved: boolean
  unlocks: number
  history: string[]
  lockedPlacements: Record<string, Position>
}

type ReadDailyState = Omit<DailySavedState, 'history'> & { history?: string[] }

export function readDailyProgress(storage: Storage, seed: string): ReadDailyState | null {
  const raw = storage.getItem(seed)
  if (raw === null) return null
  const value: unknown = JSON.parse(raw)
  if (
    value === null || typeof value !== 'object' || Array.isArray(value) ||
    !('solved' in value) || typeof value.solved !== 'boolean'
  ) {
    throw new Error('Stored Daily result is invalid')
  }
  const unlocks = 'unlocks' in value ? value.unlocks : 'undos' in value ? value.undos : undefined
  if (typeof unlocks !== 'number' || !Number.isSafeInteger(unlocks) || unlocks < 0 ||
    (!('unlocks' in value) && !value.solved)) {
    throw new Error('Stored Daily unlock count is invalid')
  }
  let history: string[] | undefined
  if ('history' in value) {
    if (!Array.isArray(value.history) ||
      !value.history.every((item) => typeof item === 'string' && DAILY_HISTORY_SYMBOLS.has(item))) {
      throw new Error('Stored Daily history is invalid')
    }
    history = value.history
  } else if (!value.solved) {
    throw new Error('Stored Daily history is missing')
  }
  const placementEntries: [string, Position][] = []
  if ('lockedPlacements' in value) {
    if (value.lockedPlacements === null || typeof value.lockedPlacements !== 'object' ||
      Array.isArray(value.lockedPlacements)) {
      throw new Error('Stored Daily placements are invalid')
    }
    for (const [id, position] of Object.entries(value.lockedPlacements)) {
      if (position === null || typeof position !== 'object' ||
        !('x' in position) || !('y' in position) ||
        typeof position.x !== 'number' || typeof position.y !== 'number' ||
        !Number.isInteger(position.x) || !Number.isInteger(position.y) ||
        position.x < 0 || position.x >= 5 || position.y < 0 || position.y >= 5) {
        throw new Error(`Stored Daily placement for ${id} is invalid`)
      }
      placementEntries.push([id, { x: position.x, y: position.y }])
    }
  }
  return { solved: value.solved, unlocks, history, lockedPlacements: Object.fromEntries(placementEntries) }
}

export function getLockedPlacements(ominoes: Omino[], lockedSequence: string[]): Record<string, Position> {
  return Object.fromEntries(lockedSequence.map((id) => {
    const omino = ominoes.find((piece) => piece.id === id)
    if (!omino?.isLocked || !omino.boardPosition || !fitsBoard(omino, omino.boardPosition)) {
      throw new Error(`Cannot save invalid locked omino: ${id}`)
    }
    return [id, omino.boardPosition]
  }))
}

export function restoreLockedPlacements(puzzle: Puzzle, placements: Record<string, Position>): {
  ominoes: Omino[]
  lockedSequence: string[]
} {
  const pieces = new Map(puzzle.ominoes.map((omino) => [omino.id, omino]))
  const lockedSequence = Object.keys(placements).filter((id) => pieces.has(id))
  for (const id of lockedSequence) {
    const omino = pieces.get(id)!
    if (!fitsBoard(omino, placements[id])) throw new Error(`Stored Daily placement for ${id} does not fit the board`)
  }
  return {
    ominoes: puzzle.ominoes.map((omino) => {
      const position = Object.hasOwn(placements, omino.id) ? placements[omino.id] : undefined
      return position
        ? { ...omino, isLocked: true, boardPosition: position }
        : { ...omino, isLocked: false, boardPosition: undefined }
    }),
    lockedSequence,
  }
}

export function readRushBest(storage: Storage): number {
  const raw = storage.getItem(RUSH_BEST_KEY)
  if (raw === null) return 0
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Stored Rush best is invalid')
  }
  return value
}

export function arcadeBestKey(modeId: string): string {
  return `enshiftification_best_${modeId}`
}

export function readArcadeBest(storage: Storage, modeId: string): number {
  const raw = storage.getItem(arcadeBestKey(modeId))
  if (raw === null) return 0
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Stored Arcade best for ${modeId} is invalid`)
  }
  return value
}
