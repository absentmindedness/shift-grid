import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, rmdir, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  GENERATOR_VERSION,
  OMINO_COUNT,
  countSolutions,
  createTargetBoard,
  formatUtcDate,
  generateDailyPuzzle,
  generatePuzzle,
  parseDictionary,
  savePuzzle,
} from '../scripts/generate-puzzle.ts'
import { fitsBoard } from '../src/utils/engine.ts'
import { ARCADE_MODES, DAILY_MIN_OVERLAPPING_CELLS, DAILY_MIN_TRIPLE_OVERLAPPING_CELLS, DAILY_MIN_ZIPF, DICTIONARY_LOCALE } from '../src/config.ts'
import { extractWords, getCurrentBoardView } from '../src/utils/validation.ts'
import { SHAPES, generatePuzzle as generateSeededPuzzle, generatePuzzleFromWords, parseZipfScores } from '../src/utils/puzzleGenerator.ts'
import { createRng } from '../src/utils/prng.ts'

const dictionary = new Set(['SHIRT', 'DITTO', 'SCOOP', 'SODAS', 'INTRO', 'TROOP'])

test('all distinct shape rotations are available without duplicates', () => {
  const key = (cells) => cells.map(({ x, y }) => `${x},${y}`).sort().join(';')
  const keys = new Set(SHAPES.map(key))
  assert.equal(keys.size, SHAPES.length)

  for (const cells of SHAPES) {
    const width = Math.max(...cells.map(({ x }) => x)) + 1
    const rotated = cells.map(({ x, y }) => ({ x: y, y: width - 1 - x }))
    assert.ok(keys.has(key(rotated)), `missing rotation of ${key(cells)}`)
  }

  const fromRows = (...rows) => rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) => cell === '#' ? [{ x, y }] : []))
  assert.ok(keys.has(key(fromRows('###', '.#.', '###'))))
  for (const rows of [
    ['#..', '#..', '###'], ['###', '#..', '#..'],
    ['###', '..#', '..#'], ['..#', '..#', '###'],
  ]) {
    assert.ok(keys.has(key(fromRows(...rows))))
  }

  const defs = Object.fromEntries([...dictionary].map((word) => [word, { zipf: 5 }]))
  const puzzle = generateSeededPuzzle({
    dicRaw: [...dictionary].join('\n'), defs, minZipf: 4, seed: 'rotation-96', ominoCount: 2,
  })
  assert.ok(puzzle.ominoes.some((omino) => key(omino.cells) === key(fromRows('###', '.#.', '###'))))
})

test('profanity-flagged definitions are excluded from puzzle targets', () => {
  const defs = {
    shirt: { zipf: 5, definition: 'FLAG_PROFANITY' },
    ditto: { zipf: 5, definition: 'A definition. FLAG_PROFANITY' },
    scoop: { zipf: 5, definition: 'A definition.' },
    sodas: { zipf: 5 },
  }
  assert.deepEqual([...parseZipfScores(JSON.stringify(defs), dictionary)], [['SCOOP', 5], ['SODAS', 5]])
  assert.throws(() => generateSeededPuzzle({
    dicRaw: 'SHIRT\nDITTO',
    defs,
    minZipf: 4,
    seed: 'flagged-targets',
  }), /No eligible words have zipf/)
})

test('solution logging is opt-in and reports the winning grid and placements', (context) => {
  const log = context.mock.method(console, 'log', () => {})
  const generate = (debugSolution) => generatePuzzleFromWords(
    '2026-01-01', dictionary, dictionary, createRng('debug-solution'), 3, debugSolution,
  )

  const puzzle = generate(false)
  assert.equal(log.mock.callCount(), 0)
  assert.deepEqual(generate(true), puzzle)
  assert.equal(log.mock.callCount(), 1)

  const [label, output] = log.mock.calls[0].arguments
  const solution = JSON.parse(output)
  assert.equal(label, 'Puzzle solution:')
  assert.equal(solution.date, puzzle.date)
  assert.deepEqual(solution.words, puzzle.answers)
  assert.equal(solution.ominoes.length, puzzle.ominoes.length)
  const placed = puzzle.ominoes.map((omino) => {
    const placement = solution.ominoes.find((item) => item.id === omino.id)
    assert.ok(placement)
    assert.equal(placement.modifier, omino.modifier)
    assert.equal(placement.colorClass, omino.colorClass)
    assert.ok(fitsBoard(omino, placement.boardPosition))
    return { ...omino, boardPosition: placement.boardPosition }
  })
  const rows = (cells) => Array.from({ length: 5 }, (_, y) =>
    cells.slice(y * 5, y * 5 + 5).map((cell) => cell.isBlackSquare ? '#' : cell.baseLetter).join(''),
  )
  const solved = getCurrentBoardView(puzzle.board, placed)
  assert.deepEqual(solution.initialGrid, rows(puzzle.board))
  assert.deepEqual(solution.solvedGrid, rows(solved))
  assert.deepEqual(extractWords(solved), puzzle.answers)
})

test('generated solutions meet the requested letter-cell overlap minimum', (context) => {
  const log = context.mock.method(console, 'log', () => {})
  const dicRaw = [...dictionary].join('\n')
  const defs = Object.fromEntries([...dictionary].map((word) => [word, { zipf: 5 }]))
  const control = generateSeededPuzzle({
    dicRaw, defs, minZipf: 4, seed: 'overlap-control-9', ominoCount: 3, debugSolution: true,
  })
  const controlSolution = JSON.parse(log.mock.calls[0].arguments[1])
  const controlPlaced = control.ominoes.map((omino) => ({
    ...omino,
    boardPosition: controlSolution.ominoes.find((item) => item.id === omino.id).boardPosition,
  }))
  const controlOverlaps = control.board.filter((cell) => !cell.isBlackSquare &&
    controlPlaced.filter((omino) => omino.cells.some((part) =>
      part.x + omino.boardPosition.x === cell.x && part.y + omino.boardPosition.y === cell.y,
    )).length >= 2,
  )
  assert.equal(controlOverlaps.length, 1)
  const controlBlackOverlaps = control.board.filter((cell) => cell.isBlackSquare &&
    controlPlaced.filter((omino) => omino.cells.some((part) =>
      part.x + omino.boardPosition.x === cell.x && part.y + omino.boardPosition.y === cell.y,
    )).length >= 2,
  )
  assert.equal(controlBlackOverlaps.length, 1)
  for (const [ominoCount, minOverlappingCells] of [[2, 1], [3, 2], [4, 2]]) {
    const puzzle = generateSeededPuzzle({
      dicRaw, defs, minZipf: 4, seed: `overlap-${ominoCount}-0`,
      ominoCount, minOverlappingCells, debugSolution: true,
    })
    const solution = JSON.parse(log.mock.calls.at(-1).arguments[1])
    const coverage = new Map()
    const placed = puzzle.ominoes.map((omino) => {
      const placement = solution.ominoes.find((item) => item.id === omino.id)
      assert.ok(placement)
      for (const cell of omino.cells) {
        const x = placement.boardPosition.x + cell.x
        const y = placement.boardPosition.y + cell.y
        const key = `${x},${y}`
        coverage.set(key, (coverage.get(key) ?? 0) + 1)
      }
      return { ...omino, isLocked: true, boardPosition: placement.boardPosition }
    })
    const overlaps = puzzle.board.filter((cell) =>
      !cell.isBlackSquare && (coverage.get(`${cell.x},${cell.y}`) ?? 0) >= 2,
    )
    assert.ok(overlaps.length >= minOverlappingCells)
    assert.deepEqual(extractWords(getCurrentBoardView(puzzle.board, placed)), puzzle.answers)
    assert.equal(countSolutions(puzzle.board, puzzle.ominoes, dictionary), 1)
  }
  assert.equal(log.mock.callCount(), 4)

  const options = { dicRaw, defs, minZipf: 4, seed: 'invalid-overlap' }
  for (const minOverlappingCells of [-1, 0.5, 22, NaN]) {
    assert.throws(() => generateSeededPuzzle({ ...options, minOverlappingCells }), /minOverlappingCells/)
  }
  assert.throws(() => generateSeededPuzzle({ ...options, ominoCount: 1, minOverlappingCells: 1 }), /at least two/)
})

test('triple overlap minimum counts letter cells covered by at least three ominoes', (context) => {
  const log = context.mock.method(console, 'log', () => {})
  const dicRaw = [...dictionary].join('\n')
  const defs = Object.fromEntries([...dictionary].map((word) => [word, { zipf: 5 }]))
  const options = { dicRaw, defs, minZipf: 4, debugSolution: true }
  const generate = (settings) => {
    const puzzle = generateSeededPuzzle({ ...options, ...settings })
    const solution = JSON.parse(log.mock.calls.at(-1).arguments[1])
    const placed = puzzle.ominoes.map((omino) => ({
      ...omino,
      isLocked: true,
      boardPosition: solution.ominoes.find((item) => item.id === omino.id).boardPosition,
    }))
    const overlaps = puzzle.board.filter((cell) =>
      placed.filter((omino) => omino.cells.some((part) =>
        part.x + omino.boardPosition.x === cell.x && part.y + omino.boardPosition.y === cell.y,
      )).length >= 3,
    )
    return { puzzle, placed, overlaps }
  }

  const control = generate({ seed: 'triple-case-6', ominoCount: 4 })
  assert.ok(control.overlaps.some((cell) => cell.isBlackSquare))
  assert.equal(control.overlaps.filter((cell) => !cell.isBlackSquare).length, 0)
  assert.deepEqual(generate({ seed: 'triple-case-6', ominoCount: 4, minTripleOverlappingCells: 0 }).puzzle, control.puzzle)
  const constrained = generate({ seed: 'triple-case-6', ominoCount: 4, minTripleOverlappingCells: 1 })
  assert.ok(constrained.overlaps.filter((cell) => !cell.isBlackSquare).length >= 1)
  assert.notDeepEqual(constrained.puzzle, control.puzzle)

  const multiple = generate({
    seed: 'triple-search-6', ominoCount: 3, minOverlappingCells: 2, minTripleOverlappingCells: 2,
  })
  assert.ok(multiple.overlaps.filter((cell) => !cell.isBlackSquare).length >= 2)
  for (const { puzzle, placed } of [constrained, multiple]) {
    assert.deepEqual(extractWords(getCurrentBoardView(puzzle.board, placed)), puzzle.answers)
    assert.equal(countSolutions(puzzle.board, puzzle.ominoes, dictionary), 1)
  }

  for (const minTripleOverlappingCells of [-1, 0.5, 22, NaN, Infinity]) {
    assert.throws(() => generateSeededPuzzle({ ...options, seed: 'invalid', minTripleOverlappingCells }), /minTripleOverlappingCells/)
  }
  assert.throws(() => generateSeededPuzzle({
    ...options, seed: 'invalid', ominoCount: 2, minTripleOverlappingCells: 1,
  }), /at least three/)
})

test('initial valid word limit includes solution and other dictionary words', async () => {
  const dicRaw = await readFile(new URL('../src/data/en-GB_5_letters.dic', import.meta.url), 'utf8')
  const defs = JSON.parse(await readFile(new URL('../src/data/en-GB_defs.json', import.meta.url), 'utf8'))
  const words = parseDictionary(dicRaw)
  const options = { dicRaw, defs, minZipf: 4, ominoCount: 2 }
  const initialWords = (puzzle) => extractWords(puzzle.board).filter((word) => words.has(word))

  const one = generateSeededPuzzle({ ...options, seed: 'valid-word-0', maxValidWords: 1 })
  assert.equal(initialWords(one).length, 1)
  assert.ok(one.answers.includes(initialWords(one)[0]))
  const none = generateSeededPuzzle({ ...options, seed: 'valid-word-0', maxValidWords: 0 })
  assert.deepEqual(initialWords(none), [])
  assert.deepEqual(generateSeededPuzzle({ ...options, seed: 'valid-word-0' }), none)

  const two = generateSeededPuzzle({ ...options, seed: 'valid-word-25', maxValidWords: 2 })
  assert.equal(initialWords(two).length, 2)
  assert.ok(initialWords(two).some((word) => !two.answers.includes(word)))
  assert.equal(countSolutions(two.board, two.ominoes, words), 1)
  const capped = generateSeededPuzzle({ ...options, seed: 'valid-word-25', maxValidWords: 1 })
  assert.ok(initialWords(capped).length <= 1)

  for (const maxValidWords of [-1, 0.5, 7, NaN, Infinity]) {
    assert.throws(() => generateSeededPuzzle({ ...options, seed: 'invalid', maxValidWords }), /maxValidWords/)
  }
  assert.equal(ARCADE_MODES.find((mode) => mode.id === 'blitz-2').maxValidWords, 1)
  assert.equal(ARCADE_MODES.find((mode) => mode.id === 'survival-3').maxValidWords, 0)
})

test('seeded random streams are repeatable and stay in range', () => {
  const first = createRng('seed-a')
  const second = createRng('seed-a')
  const other = createRng('seed-b')
  const values = Array.from({ length: 20 }, () => first())
  assert.deepEqual(values, Array.from({ length: 20 }, () => second()))
  assert.notDeepEqual(values, Array.from({ length: 20 }, () => other()))
  assert.ok(values.every((value) => value >= 0 && value < 1))
})

test('shared generator produces the same daily puzzle for the same seed and inputs', async () => {
  const dicRaw = await readFile(new URL(`../src/data/${DICTIONARY_LOCALE}_5_letters.dic`, import.meta.url), 'utf8')
  const defs = JSON.parse(await readFile(new URL(`../src/data/${DICTIONARY_LOCALE}_defs.json`, import.meta.url), 'utf8'))
  const options = { dicRaw, defs, minZipf: DAILY_MIN_ZIPF, seed: `2026-03-05-v${GENERATOR_VERSION}-${DICTIONARY_LOCALE}`, minOverlappingCells: DAILY_MIN_OVERLAPPING_CELLS, minTripleOverlappingCells: DAILY_MIN_TRIPLE_OVERLAPPING_CELLS }
  const puzzle = generateSeededPuzzle(options)
  assert.deepEqual(generateSeededPuzzle(options), puzzle)
  assert.deepEqual(generateSeededPuzzle({ ...options, minOverlappingCells: 0 }), puzzle)
  assert.equal(puzzle.date, '2026-03-05')
  assert.equal(puzzle.version, GENERATOR_VERSION)
  assert.ok(puzzle.answers.every((word) => !defs[word.toLowerCase()]?.definition?.includes('FLAG_PROFANITY')))
  assert.equal(puzzle.ominoes.length, 4)
  assert.equal(generateSeededPuzzle({ ...options, ominoCount: 3 }).ominoes.length, 3)
  assert.equal(countSolutions(puzzle.board, puzzle.ominoes, parseDictionary(dicRaw)), 1)
  assert.notDeepEqual(generateSeededPuzzle({ ...options, seed: `2026-03-06-v${GENERATOR_VERSION}-${DICTIONARY_LOCALE}` }), puzzle)
  assert.throws(() => generateSeededPuzzle({ ...options, ominoCount: 0 }), /OMINO_COUNT/)
  assert.throws(() => generateSeededPuzzle({ ...options, minZipf: Infinity }), /Zipf/)
  const directory = await mkdtemp(join(tmpdir(), 'shiftgrid-shared-'))
  try {
    await generateDailyPuzzle(directory, { date: puzzle.date }, new Date('2026-03-05T12:00:00Z'))
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'current-puzzle.json'), 'utf8')), puzzle)
  } finally {
    await rm(join(directory, 'current-puzzle.json'), { force: true })
    await rmdir(directory)
  }
})

test('daily date uses UTC regardless of the local timezone', () => {
  const moduleUrl = new URL('../scripts/generate-puzzle.ts', import.meta.url).href
  const code = `import { formatUtcDate } from ${JSON.stringify(moduleUrl)}; console.log(formatUtcDate(new Date('2026-03-05T01:00:00Z')), formatUtcDate(new Date('2026-03-05T23:00:00Z')))`
  for (const timezone of ['America/Los_Angeles', 'Pacific/Auckland']) {
    const output = execFileSync(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '-e', code],
      { encoding: 'utf8', env: { ...process.env, TZ: timezone } },
    )
    assert.equal(output.trim(), '2026-03-05 2026-03-05')
  }
})

test('dictionary loader accepts five-letter Hunspell base entries only', () => {
  const words = parseDictionary('7\nhello/SM\nZebra\nhello\nfour\nco-op\n12345\n')
  assert.deepEqual([...words], ['HELLO', 'ZEBRA'])
  assert.throws(() => parseDictionary('2\nno\nlonger\n'), /no five-letter words/)
})

test('target boards use six distinct words', () => {
  for (let i = 0; i < 20; i++) {
    const words = extractWords(createTargetBoard(dictionary))
    assert.equal(new Set(words).size, 6)
  }
})

test('solver distinguishes zero and multiple placement solutions', () => {
  const board = Array.from({ length: 25 }, (_, index) => {
    const x = index % 5
    const y = Math.floor(index / 5)
    const isBlackSquare = x % 2 === 1 && y % 2 === 1
    return { id: `cell-${x}-${y}`, x, y, isBlackSquare, baseLetter: isBlackSquare ? '' : 'A' }
  })
  const piece = { id: 'one', modifier: 1, colorClass: 'bg-red-400', cells: [{ x: 0, y: 0 }], isLocked: false }
  const allWords = new Set(Array.from({ length: 32 }, (_, mask) =>
    Array.from({ length: 5 }, (_, bit) => mask & (1 << bit) ? 'B' : 'A').join(''),
  ))
  assert.equal(countSolutions(board, [piece], new Set(['ZZZZZ'])), 0)
  assert.equal(countSolutions(board, [piece], allWords), 2)
})

test('puzzle colours rotate by a random offset, including across the palette boundary', () => {
  const palette = [
    'bg-red-400', 'bg-blue-400', 'bg-green-400', 'bg-amber-400', 'bg-purple-400', 'bg-orange-400',
  ]
  const originalRandom = Math.random
  for (const offset of [0, palette.length - 1]) {
    let firstCall = true
    try {
      Math.random = () => {
        if (firstCall) {
          firstCall = false
          return (offset + 0.5) / palette.length
        }
        return originalRandom()
      }
      const puzzle = generatePuzzle('2026-01-01', dictionary)
      assert.deepEqual(
        puzzle.ominoes.map((omino) => omino.colorClass),
        Array.from({ length: OMINO_COUNT }, (_, index) => palette[(offset + index) % palette.length]),
      )
    } finally {
      Math.random = originalRandom
    }
  }
})

test('daily output uses randomness and independently has exactly one solution', () => {
  const originalRandom = Math.random
  let randomCalls = 0
  let puzzle
  try {
    Math.random = () => {
      randomCalls++
      return originalRandom()
    }
    puzzle = generatePuzzle('2026-01-01', dictionary)
  } finally {
    Math.random = originalRandom
  }
  assert.ok(randomCalls > 0)
  assert.deepEqual(Object.keys(puzzle).sort(), ['answers', 'board', 'date', 'ominoes', 'version'])
  assert.equal(puzzle.answers.length, 6)
  assert.ok(puzzle.answers.every((word) => dictionary.has(word)))
  assert.equal(puzzle.date, '2026-01-01')
  assert.equal(puzzle.version, GENERATOR_VERSION)
  assert.equal(puzzle.board.length, 25)
  assert.equal(puzzle.board.filter((cell) => cell.isBlackSquare).length, 4)
  assert.equal(puzzle.ominoes.length, OMINO_COUNT)
  assert.equal(new Set(puzzle.ominoes.map((omino) => omino.id)).size, OMINO_COUNT)
  assert.equal(new Set(puzzle.ominoes.map((omino) => omino.colorClass)).size, OMINO_COUNT)
  assert.equal(new Set(puzzle.ominoes.map((omino) => JSON.stringify(omino.cells))).size, OMINO_COUNT)
  assert.ok(puzzle.ominoes.every((omino) =>
    !omino.isLocked && omino.boardPosition === undefined &&
    [-2, -1, 1, 2].includes(omino.modifier),
  ))
  assert.ok(puzzle.ominoes.some((omino) =>
    omino.cells.length > 4 || (omino.cells.length === 4 &&
      (Math.max(...omino.cells.map((cell) => cell.x)) >= 2 ||
        Math.max(...omino.cells.map((cell) => cell.y)) >= 2)),
  ))
  assert.equal(countSolutions(puzzle.board, puzzle.ominoes, dictionary), 1)

  let independentCount = 0
  function enumerate(placed, index) {
    if (index === puzzle.ominoes.length) {
      const words = extractWords(getCurrentBoardView(puzzle.board, placed))
      if (words.every((word) => dictionary.has(word))) independentCount++
      return
    }
    const omino = puzzle.ominoes[index]
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const position = { x, y }
        if (fitsBoard(omino, position)) {
          enumerate([...placed, { ...omino, boardPosition: position }], index + 1)
        }
      }
    }
  }
  enumerate([], 0)
  assert.equal(independentCount, 1)
})

test('writes the puzzle for the app', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'shiftgrid-generator-'))
  try {
    const puzzle = generatePuzzle('2026-01-01', dictionary)
    await savePuzzle(puzzle, directory)
    const savedPuzzle = JSON.parse(await readFile(join(directory, 'current-puzzle.json'), 'utf8'))
    assert.deepEqual(savedPuzzle, puzzle)
    assert.equal(countSolutions(savedPuzzle.board, savedPuzzle.ominoes, dictionary), 1)
  } finally {
    await rm(join(directory, 'current-puzzle.json'), { force: true })
    await rmdir(directory)
  }
})

test('checked-in puzzle is uniquely solvable using the app dictionary', async () => {
  const puzzle = JSON.parse(await readFile(new URL('../src/data/current-puzzle.json', import.meta.url), 'utf8'))
  const words = parseDictionary(await readFile(new URL(`../src/data/${DICTIONARY_LOCALE}_5_letters.dic`, import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(puzzle).sort(), ['answers', 'board', 'date', 'ominoes', 'version'])
  assert.equal(puzzle.answers.length, 6)
  assert.ok(puzzle.answers.every((word) => words.has(word)))
  assert.match(puzzle.date, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(Number.isInteger(puzzle.version) && puzzle.version <= GENERATOR_VERSION)
  assert.ok(puzzle.ominoes.every((omino) => [-2, -1, 1, 2].includes(omino.modifier)))
  assert.equal(countSolutions(puzzle.board, puzzle.ominoes, words), 1)
})

test('daily generation skips matching versions, regenerates mismatches, and surfaces invalid files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'shiftgrid-daily-'))
  const puzzleFile = join(directory, 'current-puzzle.json')
  const inputDictionary = join(directory, 'words.txt')
  const now = new Date('2026-03-05T00:15:00Z')
  try {
    assert.equal(formatUtcDate(now), '2026-03-05')
    await writeFile(inputDictionary, [...dictionary].join('\n'))
    assert.equal(await generateDailyPuzzle(directory, { dictionary: inputDictionary }, now), 'generated')
    const initial = await readFile(puzzleFile, 'utf8')
    assert.equal(JSON.parse(initial).date, '2026-03-05')
    const oldTime = new Date('2020-01-01T00:00:00Z')
    await utimes(puzzleFile, oldTime, oldTime)
    assert.equal(await generateDailyPuzzle(directory, {
      date: '2025-01-01',
      dictionary: join(directory, 'missing.txt'),
    }, now), 'skipped')
    assert.equal((await stat(puzzleFile)).mtimeMs, oldTime.getTime())
    assert.equal(await readFile(puzzleFile, 'utf8'), initial)

    await writeFile(puzzleFile, JSON.stringify({
      ...JSON.parse(initial),
      ominoes: JSON.parse(initial).ominoes.slice(0, OMINO_COUNT - 1),
    }))
    assert.equal(await generateDailyPuzzle(directory, { dictionary: inputDictionary }, now), 'generated')
    assert.equal(JSON.parse(await readFile(puzzleFile, 'utf8')).ominoes.length, OMINO_COUNT)

    for (const version of [undefined, GENERATOR_VERSION - 1, GENERATOR_VERSION + 1]) {
      await writeFile(puzzleFile, `${JSON.stringify({ ...JSON.parse(initial), version })}${' '.repeat(1000)}`)
      await utimes(puzzleFile, oldTime, oldTime)
      assert.equal(await generateDailyPuzzle(directory, { dictionary: inputDictionary }, now), 'generated')
      assert.ok((await stat(puzzleFile)).mtimeMs > oldTime.getTime())
      const saved = await readFile(puzzleFile, 'utf8')
      const regenerated = JSON.parse(saved)
      assert.equal(saved, JSON.stringify(regenerated, null, 2))
      assert.equal(regenerated.date, '2026-03-05')
      assert.equal(regenerated.version, GENERATOR_VERSION)
      assert.equal(countSolutions(regenerated.board, regenerated.ominoes, dictionary), 1)
    }
    await writeFile(puzzleFile, JSON.stringify({ ...JSON.parse(initial), date: '2025-01-01' }))
    assert.equal(await generateDailyPuzzle(directory, { dictionary: inputDictionary }, now), 'generated')
    assert.equal(JSON.parse(await readFile(puzzleFile, 'utf8')).date, '2026-03-05')

    await writeFile(puzzleFile, '{bad json')
    await assert.rejects(generateDailyPuzzle(directory, {}, now), SyntaxError)
    assert.equal(await readFile(puzzleFile, 'utf8'), '{bad json')
  } finally {
    await rm(puzzleFile, { force: true })
    await rm(inputDictionary, { force: true })
    await rmdir(directory)
  }
})
