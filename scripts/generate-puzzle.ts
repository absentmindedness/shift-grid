import { writeFileSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { Puzzle } from '../src/types.ts'
import { DAILY_MIN_OVERLAPPING_CELLS, DAILY_MIN_TRIPLE_OVERLAPPING_CELLS, DICTIONARY_LOCALE, DAILY_MIN_ZIPF } from '../src/config.ts'
import {
  GENERATOR_VERSION,
  OMINO_COUNT,
  createTargetBoard as createSeededTargetBoard,
  generatePuzzleFromWords,
  parseDictionary,
  parseZipfScores,
} from '../src/utils/puzzleGenerator.ts'
import { createRng } from '../src/utils/prng.ts'

export { GENERATOR_VERSION, OMINO_COUNT as OMINO_COUNT, countSolutions, parseDictionary } from '../src/utils/puzzleGenerator.ts'

export function createTargetBoard(dictionary: Set<string>) {
  return createSeededTargetBoard(dictionary, Math.random)
}

export function generatePuzzle(date: string, dictionary: Set<string>, targetPool = dictionary): Puzzle {
  return generatePuzzleFromWords(date, dictionary, targetPool, Math.random)
}

const DATA_DIRECTORY = fileURLToPath(new URL('../src/data/', import.meta.url))

export async function savePuzzle(puzzle: Puzzle, directory: string): Promise<void> {
  await mkdir(directory, { recursive: true })
  writeFileSync(join(directory, 'current-puzzle.json'), JSON.stringify(puzzle, null, 2), 'utf-8')
}

export function formatUtcDate(now: Date): string {
  return now.toISOString().split('T')[0]
}

export async function generateDailyPuzzle(
  directory: string,
  options: { date?: string; dictionary?: string; force?: boolean },
  now = new Date(),
): Promise<'generated' | 'skipped'> {
  const today = formatUtcDate(now)
  const date = options.date ?? today
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Date must be a valid YYYY-MM-DD date')
  }
  let existingContent: string | undefined
  try {
    existingContent = await readFile(join(directory, 'current-puzzle.json'), 'utf8')
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  if (existingContent !== undefined && !options.force) {
    const existing: unknown = JSON.parse(existingContent)
    const data = existing !== null && typeof existing === 'object' ? existing : {}
    const existingDate = 'date' in data ? data.date : undefined
    const existingVersion = 'version' in data ? data.version : undefined
    const existingOminoes = 'ominoes' in data ? data.ominoes : undefined
    if (existingDate === today && existingVersion === GENERATOR_VERSION &&
      Array.isArray(existingOminoes) && existingOminoes.length === OMINO_COUNT) {
      return 'skipped'
    }
    if (existingVersion !== GENERATOR_VERSION) {
      console.log(`Version mismatch (Old: ${String(existingVersion)}, New: ${GENERATOR_VERSION}). Regenerating today's puzzle...`)
    }
  }

  let dictionary: Set<string>
  let targetPool: Set<string>
  let zipfScores: Map<string, number> | undefined
  if (options.dictionary) {
    dictionary = parseDictionary(await readFile(options.dictionary, 'utf8'))
    targetPool = dictionary
  } else {
    dictionary = parseDictionary(
      await readFile(join(DATA_DIRECTORY, `${DICTIONARY_LOCALE}_5_letters.dic`), 'utf8'),
    )
    zipfScores = parseZipfScores(
      await readFile(join(DATA_DIRECTORY, `${DICTIONARY_LOCALE}_defs.json`), 'utf8'),
      dictionary,
    )
    targetPool = new Set([...zipfScores].filter(([, zipf]) => zipf >= DAILY_MIN_ZIPF).map(([word]) => word))
    if (targetPool.size === 0) throw new Error(`No eligible words have zipf >= ${DAILY_MIN_ZIPF}`)
  }
  const seed = `${date}-v${GENERATOR_VERSION}-${DICTIONARY_LOCALE}`
  const puzzle = generatePuzzleFromWords(date, dictionary, targetPool, createRng(seed), OMINO_COUNT, false, DAILY_MIN_OVERLAPPING_CELLS, 0, DAILY_MIN_TRIPLE_OVERLAPPING_CELLS)
  console.log(`Target words: ${puzzle.answers.map((word) => {
    const zipf = zipfScores?.get(word)
    return zipf === undefined ? word : `${word} (zipf ${zipf})`
  }).join(', ')}`)
  console.log(`Modifiers: ${puzzle.ominoes.map((omino) => omino.modifier).join(', ')}`)
  await savePuzzle(puzzle, directory)
  return 'generated'
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      date: { type: 'string' },
      dictionary: { type: 'string' },
      force: { type: 'boolean' },
    },
    strict: true,
  })
  const directory = DATA_DIRECTORY
  const now = new Date()
  const date = values.date ?? formatUtcDate(now)
  const result = await generateDailyPuzzle(directory, { ...values, date }, now)
  if (result === 'skipped') {
    console.log(`Puzzle for today (v${GENERATOR_VERSION}) already exists. Skipping.`)
    return
  }
  console.log(`Generated puzzle for ${date} in src/data/current-puzzle.json`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error('Puzzle generation failed:', error)
    process.exitCode = 1
  })
}
