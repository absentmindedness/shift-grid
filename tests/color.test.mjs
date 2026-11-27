import assert from 'node:assert/strict'
import test from 'node:test'
import { getButtonColor, getCellBackground, getOminoColor, getPaleColor } from '../src/utils/color.ts'

test('orange ominoes use orange for board cells and controls', () => {
  assert.equal(getOminoColor('bg-orange-400'), '#fb923c')
})

test('button colors use omino hex for standard 400 classes and defer to Tailwind otherwise', () => {
  assert.equal(getButtonColor('bg-green-400'), '#86efac')
  assert.equal(getButtonColor('bg-purple-400'), '#d8b4fe')
  assert.equal(getButtonColor('bg-teal-400'), undefined)
  assert.equal(getButtonColor('bg-green-300'), undefined)
})

test('pale colors map arcade button color classes to pale backgrounds', () => {
  assert.equal(getPaleColor('bg-green-400'), '#dcfce7')
  assert.equal(getPaleColor('bg-purple-400'), '#f3e8ff')
  assert.equal(getPaleColor('bg-unknown-400'), '#f1f5f9')
})

test('cell background is undefined for no colors and solid for one color', () => {
  assert.equal(getCellBackground([]), undefined)
  assert.equal(getCellBackground(['red']), 'red')
})

test('cell background repeats all stripes twice for two, three, and four colors', () => {
  assert.equal(
    getCellBackground(['red', 'blue']),
    'repeating-linear-gradient(135deg, red 0% 25%, blue 25% 50%)',
  )
  assert.equal(
    getCellBackground(['red', 'blue', 'green']),
    'repeating-linear-gradient(135deg, red 0% 16.666666666666668%, blue 16.666666666666668% 33.333333333333336%, green 33.333333333333336% 50%)',
  )
  assert.equal(
    getCellBackground(['red', 'blue', 'green', 'amber']),
    'repeating-linear-gradient(135deg, red 0% 12.5%, blue 12.5% 25%, green 25% 37.5%, amber 37.5% 50%)',
  )
})
