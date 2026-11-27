import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ARCADE_MODES, getArcadeOminoCount } from '../src/config.ts'
import { generatePuzzle } from '../src/utils/puzzleGenerator.ts'

test('modes without ominoIncreaseAtBoards keep their fixed ominoCount', () => {
  const blitz = ARCADE_MODES.find((mode) => mode.id === 'blitz-2')
  assert.ok(blitz)
  assert.equal(blitz.ominoIncreaseAtBoards, undefined)
  for (const boardNumber of [1, 2, 4, 7, 11, 25]) {
    assert.equal(getArcadeOminoCount(blitz, boardNumber), blitz.ominoCount)
  }
})

test('survival progresses ominoCount at configured board thresholds and caps at 6', () => {
  const survival = ARCADE_MODES.find((mode) => mode.id === 'survival-3')
  assert.ok(survival)
  const expected = [
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 3],
    [6, 3],
    [7, 4],
    [10, 4],
    [11, 5],
    [20, 5],
  ]
  for (const [boardNumber, count] of expected) {
    assert.equal(getArcadeOminoCount(survival, boardNumber), count, `board ${boardNumber}`)
  }

  const uncapped = { ...survival, ominoCount: 3, ominoIncreaseAtBoards: [2, 3, 4, 5, 6] }
  assert.equal(getArcadeOminoCount(uncapped, 10), 6)
})

test('guarded overlap settings allow generating 1- and 2-omino survival boards without throwing', async () => {
  const survival = ARCADE_MODES.find((mode) => mode.id === 'survival-3')
  assert.ok(survival)
  const [dicRaw, defsRaw] = await Promise.all([
    readFile(new URL('../src/data/en-GB_5_letters.dic', import.meta.url), 'utf8'),
    readFile(new URL('../src/data/en-GB_defs.json', import.meta.url), 'utf8'),
  ])
  const defs = JSON.parse(defsRaw)

  for (const boardNumber of [1, 2, 4]) {
    const currentOminoCount = getArcadeOminoCount(survival, boardNumber)
    const puzzle = generatePuzzle({
      dicRaw,
      defs,
      seed: `survival-board-${boardNumber}`,
      ominoCount: currentOminoCount,
      minZipf: survival.minZipf,
      minOverlappingCells: currentOminoCount >= 2 ? survival.minOverlappingCells : 0,
      minTripleOverlappingCells: currentOminoCount >= 3 ? survival.minTripleOverlappingCells : 0,
      maxValidWords: currentOminoCount === 1
        ? Math.max(survival.maxInitialValidWords, 2)
        : survival.maxInitialValidWords,
    })
    assert.equal(puzzle.ominoes.length, currentOminoCount)
  }
})
