import assert from 'node:assert/strict'
import test from 'node:test'
import { scoreArcadeTimeBonus, scoreRushLock } from '../src/utils/rushScoring.ts'
import { extractWords, getCurrentBoardView } from '../src/utils/validation.ts'

const dictionary = new Set(['SHIRT', 'DITTO', 'SCOOP', 'SODAS', 'INTRO', 'TROOP'])
const board = ['PEIRT', 'L_N_R', 'DIVVQ', 'A_R_O', 'SCOOP'].flatMap((row, y) =>
  Array.from(row, (letter, x) => ({
    id: `cell-${x}-${y}`, x, y, baseLetter: letter === '_' ? '' : letter, isBlackSquare: letter === '_',
  })),
)
const pieces = [
  { id: 'one', modifier: 3, colorClass: 'red', isLocked: true, boardPosition: { x: 0, y: 0 }, cells: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 },
  ] },
  { id: 'two', modifier: -2, colorClass: 'blue', isLocked: true, boardPosition: { x: 2, y: 2 }, cells: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 },
  ] },
]

test('locking scores valid board words once even after undoing and re-locking', () => {
  const scored = new Set()
  const words = extractWords(getCurrentBoardView(board, [pieces[0]]))
  const first = scoreRushLock(words, dictionary, scored)
  assert.deepEqual(first.newWords, ['SHIRT', 'SCOOP', 'SODAS'])
  assert.deepEqual(first.newWordIndices, [0, 2, 3])
  assert.equal(first.points, first.newWords.length)
  assert.equal(first.boardCleared, false)
  first.newWords.forEach((word) => scored.add(word))
  assert.deepEqual(scoreRushLock(words, dictionary, scored), {
    newWords: [], newWordIndices: [], boardCleared: false, points: 0,
  })

  const clear = scoreRushLock(extractWords(getCurrentBoardView(board, pieces)), dictionary, scored)
  assert.equal(clear.boardCleared, true)
  assert.equal(clear.points, clear.newWords.length + 10)
  assert.equal(clear.newWords.length + scored.size, 6)
})

test('a repeated word scores once, but all six valid slots still earn the clear bonus', () => {
  const scored = new Set(['SHIRT'])
  assert.deepEqual(scoreRushLock(
    ['SHIRT', 'DITTO', 'DITTO', 'SCOOP', 'SODAS', 'INTRO'],
    dictionary,
    scored,
  ), {
    newWords: ['DITTO', 'SCOOP', 'SODAS', 'INTRO'],
    newWordIndices: [1, 3, 4, 5],
    boardCleared: true,
    points: 14,
  })

  assert.equal(scored.size, 1)
  assert.equal(scoreRushLock(['SHIRT', 'DITTO', 'DITTO', 'SCOOP', 'SODAS', 'XXXXX'], dictionary, scored).boardCleared, false)
})

test('time bonuses apply only to new words and clears while playing', () => {
  const bonus = { perWord: 3, perBoard: 15 }
  assert.equal(scoreArcadeTimeBonus({ newWords: ['SHIRT'], boardCleared: false }, bonus, 'playing'), 3)
  assert.equal(scoreArcadeTimeBonus({ newWords: ['SHIRT'], boardCleared: true }, bonus, 'playing'), 18)
  assert.equal(scoreArcadeTimeBonus({ newWords: [], boardCleared: true }, bonus, 'playing'), 15)
  assert.equal(scoreArcadeTimeBonus({ newWords: [], boardCleared: false }, bonus, 'playing'), 0)
  assert.equal(scoreArcadeTimeBonus({ newWords: ['SHIRT'], boardCleared: true }, bonus, 'final-board'), 0)
  assert.equal(scoreArcadeTimeBonus({ newWords: ['SHIRT'], boardCleared: true }, null, 'playing'), 0)
})
