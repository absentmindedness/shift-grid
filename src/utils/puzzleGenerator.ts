import type { GridCell, Omino, Position, Puzzle } from '../types.ts'
import { fitsBoard } from './engine.ts'
import { extractWords, getBoardCoverage, getCurrentBoardView, isWinningBoard, parseWordList } from './validation.ts'
import { createRng } from './prng.ts'

export const GENERATOR_VERSION = 25
export const OMINO_COUNT = 4
const SEARCH_NODE_LIMIT = 20_000_000

function shape(...rows: string[]): Position[] {
  return rows.flatMap((row, y) =>
    [...row].flatMap((char, x) => char === '#' ? [{ x, y }] : []),
  )
}

export const SHAPES: Position[][] = [
  // Trominoes
  shape('###'), shape('#', '#', '#'), shape('##', '#.'), shape('##', '.#'),
  // Tetrominoes
  shape('####'), shape('#', '#', '#', '#'), shape('##', '##'), shape('###', '.#.'),
  shape('#.', '#.', '##'), shape('.#', '.#', '##'), shape('.##', '##.'), shape('##.', '.##'),
  // Pentominoes
  shape('.#.', '###', '.#.'), shape('#.#', '###'), shape('#..', '##.', '.##'),
  shape('#..', '#..', '###'), shape('##.', '.#.', '.##'), shape('.##', '.#.', '##.'),
  shape('###', '.#.', '.#.'), shape('.##', '##.', '.#.'), shape('##', '##', '#.'),
  shape('.#', '##', '.#', '.#'), shape('#.', '#.', '#.', '##'), //shape('#.#', '.#.', '#.#'),
  shape('#.', '##', '.#', '.#'), shape('#.', '#.', '##', '.#'),
  // Larger shapes
  shape('###', '#.#', '###'), shape('#.#', '###', '#.#'), shape('###', '###'),
  shape('##', '##', '##'), shape('###', '###', '###'), shape('###', '##.', '#..'),
  shape('.#.', '###', '###'), shape('.#.', '###', '.#.', '.#.'),
]
const shapeKey = (cells: Position[]) => cells.map(({ x, y }) => `${x},${y}`).sort().join(';')
const shapeKeys = new Set(SHAPES.map(shapeKey))
for (const original of [...SHAPES]) {
  let rotated = original
  for (let turn = 0; turn < 3; turn++) {
    const maxY = Math.max(...rotated.map(({ y }) => y))
    rotated = rotated.map(({ x, y }) => ({ x: maxY - y, y: x }))
    const key = shapeKey(rotated)
    if (!shapeKeys.has(key)) {
      SHAPES.push(rotated)
      shapeKeys.add(key)
    }
  }
}
const LARGE_SHAPES = SHAPES.filter((cells) => {
  const width = Math.max(...cells.map((cell) => cell.x)) + 1
  const height = Math.max(...cells.map((cell) => cell.y)) + 1
  return cells.length > 4 || (cells.length === 4 && Math.max(width, height) >= 3)
})
const MODIFIERS = [-2, -1, 1, 2]
const COLOURS = [
  'bg-red-400', 'bg-blue-400', 'bg-green-400', 'bg-amber-400', 'bg-purple-400', 'bg-orange-400',
]
const WORD_LINES = [
  [0, 1, 2, 3, 4], [10, 11, 12, 13, 14], [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20], [2, 7, 12, 17, 22], [4, 9, 14, 19, 24],
]
const RARE_LETTERS = new Set(['J', 'Q', 'X', 'Z'])

export function parseDictionary(content: string): Set<string> {
  const words = parseWordList(content)
  if (words.size === 0) throw new Error('Dictionary contains no five-letter words')
  return words
}

export type Definitions = Record<string, { zipf?: number; definition?: string }>

function getZipfScores(entries: Definitions, dictionary: Set<string>): Map<string, number> {
  const scores = new Map<string, number>()
  for (const [key, entry] of Object.entries(entries)) {
    const word = key.toUpperCase()
    if (/^[A-Z]{5}$/.test(word) && dictionary.has(word) && typeof entry?.zipf === 'number' &&
      !entry.definition?.includes('FLAG_PROFANITY')) {
      scores.set(word, entry.zipf)
    }
  }
  return scores
}

export function parseZipfScores(json: string, dictionary: Set<string>): Map<string, number> {
  const entries: Definitions = JSON.parse(json)
  return getZipfScores(entries, dictionary)
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)]
}

function validPlacements(omino: Omino): Position[] {
  const positions: Position[] = []
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      if (fitsBoard(omino, { x, y })) positions.push({ x, y })
    }
  }
  return positions
}

export function createTargetBoard(dictionary: Set<string>, rng: () => number): GridCell[] {
  const words = [...dictionary]
  if (words.length === 0) throw new Error('Cannot create a target from an empty dictionary')
  const verticalPatterns = new Map<string, string[]>()
  for (const word of words) {
    const pattern = word[0] + word[2] + word[4]
    const matches = verticalPatterns.get(pattern) ?? []
    matches.push(word)
    verticalPatterns.set(pattern, matches)
  }

  for (let attempt = 0; attempt < 100_000; attempt++) {
    const horizontal = [pick(words, rng), pick(words, rng), pick(words, rng)]
    const vertical = [0, 2, 4].map((x) =>
      verticalPatterns.get(horizontal.map((word) => word[x]).join('')),
    )
    if (vertical.some((matches) => !matches)) continue
    const selected = vertical.map((matches) => pick(matches!, rng))
    if (new Set([...horizontal, ...selected]).size !== 6) continue

    return Array.from({ length: 25 }, (_, index) => {
      const x = index % 5
      const y = Math.floor(index / 5)
      const isBlackSquare = x % 2 === 1 && y % 2 === 1
      return {
        id: `cell-${x}-${y}`,
        x,
        y,
        baseLetter: isBlackSquare
          ? ''
          : y % 2 === 0 ? horizontal[y / 2][x] : selected[x / 2][y],
        isBlackSquare,
      }
    })
  }
  throw new Error('Could not find six intersecting dictionary words in 100,000 attempts')
}

class SearchLimitError extends Error {
  constructor() {
    super('Solver node limit exceeded')
  }
}

export function countSolutions(
  board: GridCell[],
  ominoes: Omino[],
  dictionary: Set<string>,
  nodeLimit = Infinity,
): number {
  const letters = new Int16Array(25).fill(-1)
  const seen = new Set<number>()
  for (const cell of board) {
    if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y) || cell.x < 0 ||
      cell.x > 4 || cell.y < 0 || cell.y > 4) {
      throw new Error('Board cell has invalid coordinates')
    }
    const index = cell.y * 5 + cell.x
    const isBlackSquare = cell.x % 2 === 1 && cell.y % 2 === 1
    if (seen.has(index) || cell.isBlackSquare !== isBlackSquare ||
      (isBlackSquare ? cell.baseLetter !== '' : !/^[A-Z]$/.test(cell.baseLetter))) {
      throw new Error(`Invalid board cell at (${cell.x}, ${cell.y})`)
    }
    seen.add(index)
    if (!isBlackSquare) letters[index] = cell.baseLetter.charCodeAt(0) - 65
  }
  if (seen.size !== 25) throw new Error('Board must contain all 25 cells')
  if (ominoes.length === 0) throw new Error('At least one omino is required')

  const placements = ominoes.map((omino) => {
    if (!Number.isInteger(omino.modifier) || omino.modifier === 0 ||
      omino.cells.length === 0 ||
      omino.cells.some(({ x, y }) => !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) ||
      new Set(omino.cells.map(({ x, y }) => `${x},${y}`)).size !== omino.cells.length) {
      throw new Error(`Invalid omino: ${omino.id}`)
    }
    const options = validPlacements(omino)
    if (options.length === 0) throw new Error(`Omino does not fit on the board: ${omino.id}`)
    return {
      modifier: ((omino.modifier % 26) + 26) % 26,
      options: options.map((position) =>
        omino.cells.map(({ x, y }) => (position.y + y) * 5 + position.x + x)
          .filter((index) => letters[index] !== -1),
      ),
    }
  }).sort((a, b) => a.options.length - b.options.length)

  let count = 0
  let nodes = 0
  function search(pieceIndex: number): void {
    if (count >= 2) return
    if (++nodes > nodeLimit) throw new SearchLimitError()
    if (pieceIndex === placements.length) {
      for (const line of WORD_LINES) {
        const word = String.fromCharCode(...line.map((index) => letters[index] + 65))
        if (!dictionary.has(word)) return
      }
      count++
      return
    }
    const { modifier, options } = placements[pieceIndex]
    for (const indices of options) {
      for (const index of indices) letters[index] = (letters[index] + modifier) % 26
      search(pieceIndex + 1)
      for (const index of indices) letters[index] = (letters[index] - modifier + 26) % 26
      if (count >= 2) return
    }
  }
  search(0)
  return count
}

export function generatePuzzleFromWords(
  date: string,
  dictionary: Set<string>,
  targetPool: Set<string>,
  rng: () => number,
  ominoCount = OMINO_COUNT,
  debugSolution = false,
  minOverlappingCells = 0,
  maxValidWords = 0,
  minTripleOverlappingCells = 0,
  minMultiOminoWords = 0,
  minShiftedCells = 0,
  minRareLetters = 0,
  maxRareLetters = 21,
): Puzzle {
  if (!Number.isInteger(ominoCount) || ominoCount < 1 || ominoCount > COLOURS.length) {
    throw new Error(`OMINO_COUNT must be between 1 and ${COLOURS.length}`)
  }
  if (!Number.isInteger(minOverlappingCells) || minOverlappingCells < 0 || minOverlappingCells > 21) {
    throw new Error('minOverlappingCells must be an integer between 0 and 21')
  }
  if (minOverlappingCells > 0 && ominoCount < 2) {
    throw new Error('minOverlappingCells requires at least two ominoes')
  }
  if (!Number.isInteger(minTripleOverlappingCells) || minTripleOverlappingCells < 0 || minTripleOverlappingCells > 21) {
    throw new Error('minTripleOverlappingCells must be an integer between 0 and 21')
  }
  if (minTripleOverlappingCells > 0 && ominoCount < 3) {
    throw new Error('minTripleOverlappingCells requires at least three ominoes')
  }
  if (!Number.isInteger(maxValidWords) || maxValidWords < 0 || maxValidWords > WORD_LINES.length) {
    throw new Error(`maxValidWords must be an integer between 0 and ${WORD_LINES.length}`)
  }
  if (!Number.isInteger(minMultiOminoWords) || minMultiOminoWords < 0 || minMultiOminoWords > WORD_LINES.length) {
    throw new Error(`minMultiOminoWords must be an integer between 0 and ${WORD_LINES.length}`)
  }
  if (minMultiOminoWords > 0 && ominoCount < 2) {
    throw new Error('minMultiOminoWords requires at least two ominoes')
  }
  if (!Number.isInteger(minShiftedCells) || minShiftedCells < 0 || minShiftedCells > 21) {
    throw new Error('minShiftedCells must be an integer between 0 and 21')
  }
  if (!Number.isInteger(minRareLetters) || minRareLetters < 0 || minRareLetters > 21) {
    throw new Error('minRareLetters must be an integer between 0 and 21')
  }
  if (!Number.isInteger(maxRareLetters) || maxRareLetters < minRareLetters || maxRareLetters > 21) {
    throw new Error('maxRareLetters must be an integer between minRareLetters and 21')
  }
  const colourOffset = Math.floor(rng() * COLOURS.length)
  let target: GridCell[] = []
  for (let attempt = 0; attempt < 1_000; attempt++) {
    if (attempt % 25 === 0) target = createTargetBoard(targetPool, rng)
    const availableShapes = [...SHAPES]
    const placed = Array.from({ length: ominoCount }, (_, index) => {
      const cells = index === 0
        ? pick(LARGE_SHAPES, rng)
        : pick(availableShapes, rng)
      availableShapes.splice(availableShapes.indexOf(cells), 1)
      const omino: Omino = {
        id: `omino-${index + 1}`,
        modifier: pick(MODIFIERS, rng),
        colorClass: COLOURS[(colourOffset + index) % COLOURS.length],
        cells,
        isLocked: true,
      }
      let boardPosition: Position
      do {
        boardPosition = { x: Math.floor(rng() * 5), y: Math.floor(rng() * 5) }
      } while (!fitsBoard(omino, boardPosition))
      return { ...omino, boardPosition }
    })
    if (minOverlappingCells > 0 || minTripleOverlappingCells > 0 || minMultiOminoWords > 0) {
      const coverage = getBoardCoverage(target, placed)
      const overlappingLetterCells = coverage.filter((covering, index) =>
        !target[index].isBlackSquare && covering.length >= 2,
      ).length
      const tripleOverlappingLetterCells = coverage.filter((covering, index) =>
        !target[index].isBlackSquare && covering.length >= 3,
      ).length
      if (overlappingLetterCells < minOverlappingCells ||
        tripleOverlappingLetterCells < minTripleOverlappingCells) continue

      if (minMultiOminoWords > 0) {
        const multiOminoWords = WORD_LINES.filter((line) => {
          const touchingIds = new Set<string>()
          for (const index of line) {
            for (const omino of coverage[index]) touchingIds.add(omino.id)
          }
          return touchingIds.size >= 2
        }).length
        if (multiOminoWords < minMultiOminoWords) continue
      }
    }
    const inverse = placed.map((omino) => ({ ...omino, modifier: -omino.modifier }))
    const board = getCurrentBoardView(target, inverse)

    if (minShiftedCells > 0) {
      const shiftedCells = board.filter((cell, index) =>
        !cell.isBlackSquare && cell.baseLetter !== target[index].baseLetter,
      ).length
      if (shiftedCells < minShiftedCells) continue
    }

    if (minRareLetters > 0 || maxRareLetters < 21) {
      const rareCount = board.filter((cell) =>
        !cell.isBlackSquare && RARE_LETTERS.has(cell.baseLetter),
      ).length
      if (rareCount < minRareLetters || rareCount > maxRareLetters) continue
    }

    if (extractWords(board).filter((word) => dictionary.has(word)).length > maxValidWords) continue
    if (!isWinningBoard(board, placed, dictionary)) {
      throw new Error('Generated placement does not reconstruct the target board')
    }
    let solutions: number
    try {
      solutions = countSolutions(board, placed, dictionary, SEARCH_NODE_LIMIT)
    } catch (error) {
      if (error instanceof SearchLimitError) continue
      throw error
    }
    if (solutions === 1) {
      if (debugSolution) {
        const gridRows = (cells: GridCell[]) => Array.from({ length: 5 }, (_, y) =>
          cells.slice(y * 5, y * 5 + 5).map((cell) => cell.isBlackSquare ? '#' : cell.baseLetter).join(''),
        )
        console.log('Puzzle solution:', JSON.stringify({
          date,
          initialGrid: gridRows(board),
          solvedGrid: gridRows(target),
          words: extractWords(target),
          ominoes: placed.map(({ id, modifier, colorClass, boardPosition }) => ({
            id, modifier, colorClass, boardPosition,
          })),
        }, null, 2))
      }
      const ominoes = placed.map(({ boardPosition: _position, ...omino }) => ({
        ...omino,
        isLocked: false,
      }))
      return { date, version: GENERATOR_VERSION, board, ominoes, answers: extractWords(target) }
    }
  }
  throw new Error('Could not generate a uniquely solvable puzzle in 1,000 attempts')
}

// Seeds without a date use a fixed metadata date unless the caller supplies one.
export function generatePuzzle({
  dicRaw,
  defs,
  ominoCount = OMINO_COUNT,
  minZipf,
  seed,
  debugSolution = false,
  minOverlappingCells = 0,
  maxValidWords = 0,
  minTripleOverlappingCells = 0,
  minMultiOminoWords = 0,
  minShiftedCells = 0,
  minRareLetters = 0,
  maxRareLetters = 21,
  date = /^\d{4}-\d{2}-\d{2}/.exec(seed)?.[0] ?? '1970-01-01',
}: {
  dicRaw: string
  defs: Definitions
  ominoCount?: number
  minZipf: number
  seed: string
  date?: string
  debugSolution?: boolean
  minOverlappingCells?: number
  maxValidWords?: number
  minTripleOverlappingCells?: number
  minMultiOminoWords?: number
  minShiftedCells?: number
  minRareLetters?: number
  maxRareLetters?: number
}): Puzzle {
  if (!Number.isFinite(minZipf)) throw new Error('Minimum Zipf score must be finite')
  const dictionary = parseDictionary(dicRaw)
  const targetPool = new Set(
    [...getZipfScores(defs, dictionary)].filter(([, zipf]) => zipf >= minZipf).map(([word]) => word),
  )
  if (targetPool.size === 0) throw new Error(`No eligible words have zipf >= ${minZipf}`)
  return generatePuzzleFromWords(
    date,
    dictionary,
    targetPool,
    createRng(seed),
    ominoCount,
    debugSolution,
    minOverlappingCells,
    maxValidWords,
    minTripleOverlappingCells,
    minMultiOminoWords,
    minShiftedCells,
    minRareLetters,
    maxRareLetters,
  )
}