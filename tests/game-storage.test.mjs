import assert from 'node:assert/strict'
import test from 'node:test'
import { arcadeBestKey, getLockedPlacements, readArcadeBest, readDailyProgress, readRushBest, restoreLockedPlacements, RUSH_BEST_KEY } from '../src/utils/gameStorage.ts'
import { undoLastLock } from '../src/utils/engine.ts'

function storage(values = {}) {
  return { getItem: (key) => Object.hasOwn(values, key) ? values[key] : null }
}

test('Daily results migrate legacy records and are scoped to the seed', () => {
  const saved = storage({ 'today-v20-en-GB': JSON.stringify({ solved: true, undos: 3 }) })
  assert.deepEqual(readDailyProgress(saved, 'today-v20-en-GB'), { solved: true, unlocks: 3, history: undefined, lockedPlacements: {} })
  assert.equal(readDailyProgress(saved, 'tomorrow-v20-en-GB'), null)
  const withHistory = { solved: true, undos: 1, history: ['🟦', '🔓', '🟩'] }
  assert.deepEqual(readDailyProgress(storage({ day: JSON.stringify(withHistory) }), 'day'),
    { solved: true, unlocks: 1, history: withHistory.history, lockedPlacements: {} })
})

test('Daily progress preserves placements and rejects invalid stored data', () => {
  const result = { solved: false, unlocks: 1, history: ['🟦', '🔓', '🟩'], lockedPlacements: { 'omino-2': { x: 2, y: 1 } } }
  assert.deepEqual(readDailyProgress(storage({ day: JSON.stringify(result) }), 'day'), result)
  for (const value of ['not json', '{"solved":false,"undos":0}', '{"solved":true,"undos":-1}', '{"solved":true,"undos":1.5}']) {
    assert.throws(() => readDailyProgress(storage({ day: value }), 'day'))
  }
  for (const history of [null, '🟦', [1], ['SPOILER']]) {
    assert.throws(() => readDailyProgress(storage({ day: JSON.stringify({ ...result, history }) }), 'day'), /history is invalid/)
  }
  for (const lockedPlacements of [null, [], { 'omino-1': { x: -1, y: 0 } }, { 'omino-1': { x: 0.5, y: 0 } }]) {
    assert.throws(() => readDailyProgress(storage({ day: JSON.stringify({ ...result, lockedPlacements }) }), 'day'), /placement/)
  }
})

test('Daily restores only locked pieces in lock order, filtering unknown IDs', () => {
  const ominoes = [
    { id: 'omino-1', cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }], modifier: 1, colorClass: 'bg-red-400', isLocked: true, boardPosition: { x: 2, y: 3 } },
    { id: 'omino-2', cells: [{ x: 0, y: 0 }], modifier: 1, colorClass: 'bg-blue-400', isLocked: true, boardPosition: { x: 1, y: 2 } },
    { id: 'omino-3', cells: [{ x: 0, y: 0 }], modifier: 1, colorClass: 'bg-green-400', isLocked: false, boardPosition: { x: 0, y: 0 } },
  ]
  const placements = getLockedPlacements(ominoes, ['omino-2', 'omino-1'])
  assert.deepEqual(Object.keys(placements), ['omino-2', 'omino-1'])
  const puzzle = { ominoes: ominoes.map((omino) => ({ ...omino, isLocked: false, boardPosition: undefined })) }
  const restored = restoreLockedPlacements(puzzle, { ...placements, 'unknown': { x: 0, y: 0 } })
  assert.deepEqual(restored.lockedSequence, ['omino-2', 'omino-1'])
  assert.deepEqual(restored.ominoes[0].boardPosition, { x: 2, y: 3 })
  assert.equal(restored.ominoes[2].boardPosition, undefined)
  assert.equal(undoLastLock(restored.ominoes, restored.lockedSequence).ominoes[0].isLocked, false)
  assert.throws(() => restoreLockedPlacements(puzzle, { 'omino-1': { x: 4, y: 0 } }), /does not fit/)
})
test('Rush best defaults only when absent and rejects invalid stored scores', () => {
  assert.equal(readRushBest(storage()), 0)
  assert.equal(readRushBest(storage({ 'shift-grid-rush-best': '42' })), 0)
  assert.equal(readRushBest(storage({ [RUSH_BEST_KEY]: '7' })), 7)
  for (const value of ['-1', '1.5', '"5"', 'null']) {
    assert.throws(() => readRushBest(storage({ [RUSH_BEST_KEY]: value })), /invalid/)
  }
})

test('Arcade bests are isolated by mode and reject malformed scores', () => {
  const saved = storage({ [arcadeBestKey('blitz-2')]: '12', [arcadeBestKey('survival-3')]: '25' })
  assert.equal(arcadeBestKey('blitz-2'), 'enshiftification_best_blitz-2')
  assert.equal(readArcadeBest(saved, 'blitz-2'), 12)
  assert.equal(readArcadeBest(saved, 'survival-3'), 25)
  assert.equal(readArcadeBest(saved, 'other'), 0)
  for (const value of ['not json', '-1', '1.5', '"5"', 'null']) {
    assert.throws(() => readArcadeBest(storage({ [arcadeBestKey('blitz-2')]: value }), 'blitz-2'))
  }
})
