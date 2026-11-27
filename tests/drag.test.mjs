import assert from 'node:assert/strict'
import test from 'node:test'
import { getDragGeometry, getDropAnchor, getPreviewOutlines } from '../src/utils/drag.ts'
import { fitsBoard } from '../src/utils/engine.ts'

const line = {
  id: 'line',
  modifier: -2,
  colorClass: 'bg-blue-400',
  isLocked: false,
  cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
}

test('tray overlay grows to board size while preserving the grabbed point', () => {
  const geometry = getDragGeometry(
    line,
    { x: 2, y: 0 },
    { x: 198, y: 230 },
    { left: 100, top: 200, width: 128, height: 40 },
    { left: 188, top: 200, width: 40, height: 40 },
    { left: 0, top: 0, width: 72, height: 72 },
    { x: 4, y: 4 },
  )

  assert.equal(geometry.width, 224)
  assert.equal(geometry.height, 72)
  assert.deepEqual(geometry.offset, { x: -72, y: -24 })
})

test('the grabbed cell determines the anchor and respects board bounds', () => {
  const anchor = getDropAnchor({ x: 4, y: 2 }, { x: 2, y: 0 })
  assert.deepEqual(anchor, { x: 2, y: 2 })
  assert.equal(fitsBoard(line, anchor), true)
  assert.equal(fitsBoard(line, getDropAnchor({ x: 1, y: 2 }, { x: 2, y: 0 })), false)
})

test('preview outlines only exposed edges of the hovered footprint', () => {
  const board = Array.from({ length: 25 }, (_, index) => ({ x: index % 5, y: Math.floor(index / 5) }))
  const corner = { ...line, cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }
  const outlines = getPreviewOutlines(board, corner, { x: 1, y: 1 })

  assert.deepEqual(outlines[6], { top: true, right: false, bottom: false, left: true })
  assert.deepEqual(outlines[7], { top: true, right: true, bottom: true, left: false })
  assert.deepEqual(outlines[11], { top: false, right: true, bottom: true, left: true })
  assert.equal(outlines[12], null)
  assert.ok(getPreviewOutlines(board, undefined, { x: 1, y: 1 }).every((outline) => outline === null))
  assert.ok(getPreviewOutlines(board, corner, undefined).every((outline) => outline === null))
})

test('preview outlines close at the edge when a footprint is clipped', () => {
  const board = Array.from({ length: 25 }, (_, index) => ({ x: index % 5, y: Math.floor(index / 5) }))
  const outlines = getPreviewOutlines(board, line, { x: 3, y: 2 })
  assert.deepEqual(outlines[13], { top: true, right: false, bottom: true, left: true })
  assert.deepEqual(outlines[14], { top: true, right: true, bottom: true, left: false })
  assert.equal(outlines.filter(Boolean).length, 2)
})
