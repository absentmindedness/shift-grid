import assert from 'node:assert/strict'
import test from 'node:test'
import { extractWords, getBoardModifiers, getBoardShifts, getCurrentBoardView, getWordStatuses, isWinningBoard } from '../src/utils/validation.ts'

const DICTIONARY = new Set(['SHIRT', 'DITTO', 'SCOOP', 'SODAS', 'INTRO', 'TROOP'])
const INITIAL_BOARD = ['PEIRT', 'L_N_R', 'DIVVQ', 'A_R_O', 'SCOOP'].flatMap((row, y) =>
  Array.from(row, (letter, x) => ({
    id: `cell-${x}-${y}`, x, y, baseLetter: letter === '_' ? '' : letter, isBlackSquare: letter === '_',
  })),
)
const INITIAL_OMINOES = [
  { id: 'one', modifier: 3, colorClass: 'bg-red-400', isLocked: false, cells: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 },
  ] },
  { id: 'two', modifier: -2, colorClass: 'bg-blue-400', isLocked: false, cells: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 },
  ] },
]

const solution = [
  { ...INITIAL_OMINOES[0], boardPosition: { x: 0, y: 0 }, isLocked: true },
  { ...INITIAL_OMINOES[1], boardPosition: { x: 2, y: 2 }, isLocked: true },
]

test('board view shifts placed pieces, adds overlapping modifiers, and leaves black squares blank', () => {
  const ominoes = [
    { ...INITIAL_OMINOES[0], boardPosition: { x: 1, y: 1 } },
    { ...INITIAL_OMINOES[1], boardPosition: { x: 1, y: 1 } },
  ]
  const view = getCurrentBoardView(INITIAL_BOARD, ominoes)
  assert.equal(view.length, 25)
  assert.equal(view.find((cell) => cell.x === 2 && cell.y === 1).baseLetter, 'O')
  assert.equal(view.find((cell) => cell.x === 1 && cell.y === 2).baseLetter, 'L')
  assert.equal(view.find((cell) => cell.x === 1 && cell.y === 1).baseLetter, '')
  assert.equal(INITIAL_BOARD.find((cell) => cell.x === 2 && cell.y === 1).baseLetter, 'N')
  assert.equal(getCurrentBoardView(INITIAL_BOARD, INITIAL_OMINOES)[0].baseLetter, 'P')
})

test('drag preview replaces the original placement, clips at the edge, and combines overlaps', () => {
  const ominoes = [
    { ...INITIAL_OMINOES[0], boardPosition: { x: 0, y: 0 } },
    { ...INITIAL_OMINOES[1], boardPosition: { x: 2, y: 0 }, isLocked: true },
  ]
  const preview = getCurrentBoardView(INITIAL_BOARD, ominoes, {
    ominoId: 'one', anchor: { x: 4, y: 0 },
  })
  const modifiers = getBoardModifiers(INITIAL_BOARD, ominoes, {
    ominoId: 'one', anchor: { x: 4, y: 0 },
  })
  assert.equal(modifiers[0], 0)
  assert.equal(modifiers[4], 1)
  assert.equal(modifiers[9], 3)
  assert.equal(modifiers[6], 0)
  assert.equal(preview[0].baseLetter, 'P')
  assert.equal(preview[4].baseLetter, 'U')
  assert.equal(preview[9].baseLetter, 'U')
  assert.deepEqual(ominoes[0].boardPosition, { x: 0, y: 0 })

  const outside = getCurrentBoardView(INITIAL_BOARD, ominoes, { ominoId: 'one' })
  assert.equal(outside[0].baseLetter, 'P')
  assert.equal(outside[4].baseLetter, 'R')
  assert.equal(getCurrentBoardView(INITIAL_BOARD, ominoes)[0].baseLetter, 'S')
})

test('coverage distinguishes cancelled shifts from uncovered cells, including drag previews', () => {
  const pieces = [
    { ...INITIAL_OMINOES[0], modifier: 2, boardPosition: { x: 0, y: 0 } },
    { ...INITIAL_OMINOES[1], modifier: -2, boardPosition: { x: 1, y: 0 } },
  ]
  const shifts = getBoardShifts(INITIAL_BOARD, pieces)
  assert.equal(shifts[0], 2)
  assert.equal(shifts[1], 0)
  assert.equal(shifts[4], null)

  const preview = getBoardShifts(INITIAL_BOARD, pieces, { ominoId: 'one', anchor: { x: 1, y: 1 } })
  assert.equal(preview[0], null)
  assert.equal(preview[1], -2)
  assert.equal(preview[6], 2)
  assert.equal(preview[7], 2)
  assert.equal(getBoardModifiers(INITIAL_BOARD, pieces, { ominoId: 'one', anchor: { x: 1, y: 1 } })[6], 0)
  assert.equal(getBoardShifts(INITIAL_BOARD, pieces, { ominoId: 'one' })[0], null)
  assert.equal(getBoardShifts(INITIAL_BOARD, [
    pieces[0],
    { ...pieces[1], modifier: 2 },
  ])[1], 4)
})

test('extracts six words by coordinates, regardless of board array order', () => {
  const board = getCurrentBoardView(INITIAL_BOARD, solution)
  assert.deepEqual(extractWords(board.toReversed()), [
    'SHIRT', 'DITTO', 'SCOOP', 'SODAS', 'INTRO', 'TROOP',
  ])
  assert.throws(() => extractWords(board.filter((cell) => cell.id !== 'cell-0-0')))
})

test('word indicators distinguish valid, modified, and fully placed invalid words', () => {
  const partial = [
    { ...INITIAL_OMINOES[0], boardPosition: { x: 0, y: 2 } },
    INITIAL_OMINOES[1],
  ]
  const statuses = getWordStatuses(INITIAL_BOARD, partial, DICTIONARY)
  assert.equal(statuses[0], 'inactive')
  assert.equal(statuses[1], 'modified')
  assert.equal(statuses[2], 'valid')
  assert.equal(statuses[3], 'modified')
  assert.equal(statuses[4], 'inactive')

  const allPlaced = [partial[0], { ...partial[1], boardPosition: { x: 2, y: 2 } }]
  const finalStatuses = getWordStatuses(INITIAL_BOARD, allPlaced, DICTIONARY)
  assert.equal(finalStatuses[0], 'invalid')
  assert.equal(finalStatuses[2], 'valid')
  assert.ok(finalStatuses.every((status) => status === 'valid' || status === 'invalid'))
  assert.equal(getWordStatuses(INITIAL_BOARD, solution, DICTIONARY).every((status) => status === 'valid'), true)

  const previewStatuses = getWordStatuses(INITIAL_BOARD, allPlaced, DICTIONARY, {
    ominoId: 'two', anchor: { x: 2, y: 2 },
  })
  assert.equal(previewStatuses[0], 'inactive')
  assert.equal(previewStatuses[1], 'modified')
  assert.ok(!previewStatuses.includes('invalid'))
  assert.ok(!getWordStatuses(INITIAL_BOARD, [partial[0], {
    ...partial[1], boardPosition: { x: 4, y: 4 },
  }], DICTIONARY).includes('invalid'))
})

test('cancelled shifts and black-square-only coverage do not mark a word modified', () => {
  const oneCell = (id, modifier, boardPosition) => ({
    id, modifier, boardPosition, colorClass: 'bg-red-400', isLocked: false, cells: [{ x: 0, y: 0 }],
  })
  const pieces = [
    oneCell('one', 1, { x: 0, y: 0 }),
    oneCell('two', -1, { x: 0, y: 0 }),
    oneCell('black', 1, { x: 1, y: 1 }),
    { ...oneCell('unplaced', 1, undefined) },
  ]
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, pieces, DICTIONARY),
    getWordStatuses(INITIAL_BOARD, [], DICTIONARY))
})

test('non-live word lights switch off while a piece is dragged or floating', () => {
  const floating = [
    { ...INITIAL_OMINOES[0], boardPosition: { x: 0, y: 2 } },
    INITIAL_OMINOES[1],
  ]
  const hidden = Array(6).fill('hidden')
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, INITIAL_OMINOES, DICTIONARY, {
    ominoId: 'one', anchor: { x: 0, y: 2 },
  }, false), hidden)
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, floating, DICTIONARY, undefined, false), hidden)
  assert.notDeepEqual(getWordStatuses(INITIAL_BOARD, floating, DICTIONARY, undefined, true), hidden)

  const locked = [{ ...floating[0], isLocked: true }, floating[1]]
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, locked, DICTIONARY, undefined, false),
    getWordStatuses(INITIAL_BOARD, locked, DICTIONARY))
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, INITIAL_OMINOES, DICTIONARY, undefined, false),
    getWordStatuses(INITIAL_BOARD, INITIAL_OMINOES, DICTIONARY))
  const lastFloating = [locked[0], { ...INITIAL_OMINOES[1], boardPosition: { x: 2, y: 2 } }]
  assert.deepEqual(getWordStatuses(INITIAL_BOARD, lastFloating, DICTIONARY, undefined, false), hidden)
  assert.ok(getWordStatuses(INITIAL_BOARD, [
    locked[0], { ...lastFloating[1], isLocked: true },
  ], DICTIONARY, undefined, false).includes('invalid'))
})

test('winning requires all pieces to be placed, locked, in bounds, and all words valid', () => {
  assert.equal(isWinningBoard(INITIAL_BOARD, solution, DICTIONARY), true)
  assert.equal(isWinningBoard(INITIAL_BOARD, INITIAL_OMINOES, DICTIONARY), false)
  assert.equal(isWinningBoard(INITIAL_BOARD, [solution[0], { ...solution[1], isLocked: false }], DICTIONARY), false)
  assert.equal(isWinningBoard(INITIAL_BOARD, [solution[0], { ...solution[1], boardPosition: { x: 4, y: 4 } }], DICTIONARY), false)
  assert.equal(isWinningBoard(INITIAL_BOARD, [solution[0], { ...solution[1], boardPosition: { x: 0, y: 2 } }], DICTIONARY), false)
  assert.equal(isWinningBoard(INITIAL_BOARD, solution, new Set(['SHIRT'])), false)
  assert.equal(isWinningBoard(INITIAL_BOARD, [], DICTIONARY), false)
})
