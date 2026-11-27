export const DICTIONARY_LOCALE: 'en-GB' | 'en-US' = 'en-GB'
export const DAILY_OMINO_COUNT = 4
export const DAILY_MIN_ZIPF = 2.3
// Increment GENERATOR_VERSION when changing either Daily overlap setting.
export const DAILY_MIN_OVERLAPPING_CELLS = 0
export const DAILY_MIN_TRIPLE_OVERLAPPING_CELLS = 1
export const MIN_MULTI_OMINO_WORDS = 4
export const MIN_SHIFTED_CELLS = 10
export const MIN_RARE_LETTERS = 0
export const MAX_RARE_LETTERS = 2
export const ENABLE_ARCADE = true
export const DEBUG_PUZZLE_SOLUTION = false
export const LIVE_WORD_INDICATORS = false

export interface ArcadeModeConfig {
  id: string
  title: string
  subtitle: string
  buttonColorClass: string
  bgColorClass: string
  ominoCount: number
  ominoIncreaseAtBoards?: number[] // 1-indexed board numbers where ominoCount steps up by +1
  minOverlappingCells: number
  minTripleOverlappingCells: number
  maxInitialValidWords: number
  minZipf: number
  initialSeconds: number
  onTimeUp: 'finish-board' | 'hard-stop'
  timeBonus: { perWord: number; perBoard: number } | null
}

const MAX_ARCADE_OMINO_COUNT = 6

export function getArcadeOminoCount(mode: ArcadeModeConfig, boardNumber: number): number {
  const increases = mode.ominoIncreaseAtBoards?.filter((threshold) => threshold <= boardNumber).length ?? 0
  return Math.min(MAX_ARCADE_OMINO_COUNT, mode.ominoCount + increases)
}

export const ARCADE_MODES: ArcadeModeConfig[] = [
  {
    id: 'blitz-2',
    title: '2-Omino Blitz',
    subtitle: '3 minutes to complete as many 2-Omino boards as you can. No more new boards after time runs out.',
    buttonColorClass: 'bg-green-400',
    bgColorClass: 'bg-green-100',
    ominoCount: 2,
    minOverlappingCells: 0,
    minTripleOverlappingCells: 0,
    maxInitialValidWords: 1,
    minZipf: 3.0,
    initialSeconds: 180,
    onTimeUp: 'finish-board',
    timeBonus: null,
  },
  {
    id: 'survival-3',
    title: 'Survival',
    subtitle: 'Start with 60 seconds and one Omino. Boards gain more Ominoes as you progress — lock words (+5s) and clear boards (+15s) to add time.',
    buttonColorClass: 'bg-purple-400',
    bgColorClass: 'bg-purple-200',
    ominoCount: 1,
    ominoIncreaseAtBoards: [3, 7, 12/*, 11*/], // Board 1 = 1, Boards 3–6 = 2, Boards 7–11 = 3, Boards 12+ = 4
    minOverlappingCells: 1,
    minTripleOverlappingCells: 0,
    maxInitialValidWords: 0,
    minZipf: 3.0,
    initialSeconds: 60,
    onTimeUp: 'hard-stop',
    timeBonus: { perWord: 5, perBoard: 15 },
  },
]
