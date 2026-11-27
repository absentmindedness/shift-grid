import { DEBUG_PUZZLE_SOLUTION, DICTIONARY_LOCALE } from '../config'
import { generatePuzzle } from '../utils/puzzleGenerator'
import type { Puzzle } from '../types'

export type PuzzleRequest = {
  requestId: string
  seed: string
  date: string
  minZipf: number
  ominoCount?: number
  minOverlappingCells?: number
  minTripleOverlappingCells?: number
  minMultiOminoWords?: number
  minShiftedCells?: number
  minRareLetters?: number
  maxRareLetters?: number
  maxValidWords?: number
}
export type PuzzleResponse =
  | { requestId: string; ok: true; puzzle: Puzzle }
  | { requestId: string; ok: false; error: string }

self.onmessage = async (event: MessageEvent<PuzzleRequest>) => {
  try {
    const [dictionary, definitions] = DICTIONARY_LOCALE === 'en-GB'
      ? await Promise.all([
          import('../data/en-GB_5_letters.dic?raw'),
          import('../data/en-GB_defs.json'),
        ])
      : await Promise.all([
          import('../data/en-US_5_letters.dic?raw'),
          import('../data/en-US_defs.json'),
        ])
    const puzzle = generatePuzzle({
      dicRaw: dictionary.default,
      defs: definitions.default,
      ...event.data,
      debugSolution: DEBUG_PUZZLE_SOLUTION,
    })
    const response: PuzzleResponse = { requestId: event.data.requestId, ok: true, puzzle }
    self.postMessage(response)
  } catch (error) {
    const response: PuzzleResponse = {
      requestId: event.data.requestId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
    self.postMessage(response)
  }
}
