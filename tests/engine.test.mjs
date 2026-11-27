import assert from 'node:assert/strict'
import test from 'node:test'
import { coversCell, fitsBoard, recallOmino, shiftLetter, undoLastLock } from '../src/utils/engine.ts'

const lShape = {
  id: 'l',
  modifier: 3,
  colorClass: 'bg-red-400',
  isLocked: false,
  cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }],
}
const line = {
  id: 'line',
  modifier: -2,
  colorClass: 'bg-blue-400',
  isLocked: false,
  cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
}

test('letter shifting wraps in both directions and across whole alphabets', () => {
  assert.equal(shiftLetter('A', -1), 'Z')
  assert.equal(shiftLetter('Z', 1), 'A')
  assert.equal(shiftLetter('A', -28), 'Y')
  assert.equal(shiftLetter('Z', 27), 'A')
})

test('checks every footprint coordinate against all board edges', () => {
  assert.equal(fitsBoard(lShape, { x: 3, y: 3 }), true)
  assert.equal(fitsBoard(lShape, { x: 4, y: 3 }), false)
  assert.equal(fitsBoard(lShape, { x: 3, y: 4 }), false)
  assert.equal(fitsBoard(lShape, { x: -1, y: 0 }), false)
  assert.equal(fitsBoard(lShape, { x: 0, y: -1 }), false)
  assert.equal(fitsBoard(line, { x: 2, y: 4 }), true)
  assert.equal(fitsBoard(line, { x: 3, y: 4 }), false)
})

test('only placed and occupied cells are covered', () => {
  assert.equal(coversCell(lShape, { x: 0, y: 0 }), false)
  const placed = { ...lShape, boardPosition: { x: 2, y: 1 } }
  assert.equal(coversCell(placed, { x: 2, y: 1 }), true)
  assert.equal(coversCell(placed, { x: 3, y: 1 }), true)
  assert.equal(coversCell(placed, { x: 2, y: 2 }), true)
  assert.equal(coversCell(placed, { x: 3, y: 2 }), false)
})

test('undo returns locked pieces to the tray in reverse order', () => {
  const first = { ...lShape, isLocked: true, boardPosition: { x: 0, y: 0 } }
  const second = { ...line, isLocked: true, boardPosition: { x: 2, y: 1 } }
  const result = undoLastLock([first, second], ['l', 'line'])
  assert.ok(result)
  assert.deepEqual(result.ominoes[0], first)
  assert.equal(result.ominoes[1].isLocked, false)
  assert.equal(result.ominoes[1].boardPosition, undefined)
  assert.deepEqual(result.lockedSequence, ['l'])

  const next = undoLastLock(result.ominoes, result.lockedSequence)
  assert.ok(next)
  assert.equal(next.ominoes[0].isLocked, false)
  assert.equal(next.ominoes[0].boardPosition, undefined)
  assert.deepEqual(next.lockedSequence, [])
  assert.equal(undoLastLock(next.ominoes, next.lockedSequence), null)
})

test('recall returns only the floating piece and leaves locked pieces unchanged', () => {
  const locked = { ...lShape, isLocked: true, boardPosition: { x: 0, y: 0 } }
  const floating = { ...line, boardPosition: { x: 2, y: 1 } }
  const result = recallOmino([locked, floating], 'line')
  assert.deepEqual(result[0], locked)
  assert.equal(result[1].boardPosition, undefined)
  assert.deepEqual(floating.boardPosition, { x: 2, y: 1 })
  assert.throws(() => recallOmino([locked, floating], 'l'), /not floating/)
  assert.throws(() => recallOmino([locked, floating], 'missing'), /not floating/)
})

test('undo preserves an unrelated floating piece and can be repeated beyond four locks', () => {
  const locked = Array.from({ length: 5 }, (_, index) => ({
    ...lShape,
    id: `locked-${index}`,
    isLocked: true,
    boardPosition: { x: 0, y: 0 },
  }))
  const floating = { ...line, boardPosition: { x: 2, y: 1 } }
  let state = {
    ominoes: [...locked, floating],
    lockedSequence: locked.map((omino) => omino.id),
  }

  for (let index = 4; index >= 0; index--) {
    const result = undoLastLock(state.ominoes, state.lockedSequence)
    assert.ok(result)
    assert.equal(result.ominoes[index].boardPosition, undefined)
    assert.deepEqual(result.ominoes[5], floating)
    assert.equal(result.lockedSequence.length, index)
    state = result
  }
  assert.ok(state.ominoes.slice(0, 5).every((omino) => !omino.isLocked && !omino.boardPosition))
  assert.equal(undoLastLock(state.ominoes, state.lockedSequence), null)
})
