import assert from 'node:assert/strict'
import test from 'node:test'
import { copyShareText, formatArcadeShareText, formatDailyShareText, getOminoEmoji } from '../src/utils/shareResult.ts'

test('Daily shares include the ordered timeline and no puzzle contents', () => {
  assert.equal(formatDailyShareText({ utcDate: '2026-03-19', unlocks: 0, history: ['🟥', '🟦'] }),
    'enSHIFTification · Daily (2026-03-19)\n✨ Clean Sweep · 🔓 0\n🟥🟦')
  assert.equal(formatDailyShareText({ utcDate: '2026-03-19', unlocks: 1, history: ['🟨', '🔓', '🟪'] }),
    'enSHIFTification · Daily (2026-03-19)\n✅ Solved · 🔓 1\n🟨🔓🟪')
  assert.match(formatDailyShareText({ utcDate: '2026-03-19', unlocks: 2, history: null }), /\nTimeline unavailable$/)
})

test('Arcade shares correctly represent zero, ordinary, and large board counts', () => {
  const format = (boardsCleared) => formatArcadeShareText({ modeTitle: 'Blitz', score: 42, boardsCleared })
  assert.equal(format(0), 'enSHIFTification · Blitz\n🏆 42 pts · 0 Boards Cleared\n')
  assert.equal(format(2), 'enSHIFTification · Blitz\n🏆 42 pts · 2 Boards Cleared\n🟩🟩')
  assert.equal(format(11), 'enSHIFTification · Blitz\n🏆 42 pts · 11 Boards Cleared\n🟩×11')
})

test('every puzzle palette color has a matching square and unknown colors fail', () => {
  assert.deepEqual(['red', 'blue', 'green', 'amber', 'purple', 'orange'].map((name) => getOminoEmoji(`bg-${name}-400`)),
    ['🟥', '🟦', '🟩', '🟨', '🟪', '🟧'])
  assert.throws(() => getOminoEmoji('bg-unknown-400'), /Unknown omino color/)
  assert.throws(() => getOminoEmoji('toString'), /Unknown omino color/)
})

test('clipboard fallback works inside a dialog and reports failure while restoring focus', async () => {
  const originals = Object.fromEntries(['navigator', 'document', 'HTMLElement'].map((key) =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  let restored = 0
  let removed = 0
  let copied = ''
  class Element {
    focus() { restored++ }
  }
  const focus = new Element()
  const dialog = { appendChild: (element) => { copied = element.value } }
  const textarea = { style: {}, select() {}, remove() { removed++ } }
  const document = {
    activeElement: focus,
    createElement: () => textarea,
    querySelector: () => dialog,
    body: { appendChild() { throw new Error('Textarea must be inside the open dialog') } },
    execCommand: () => true,
  }
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async () => { throw new Error('blocked') } } } })
    Object.defineProperty(globalThis, 'document', { configurable: true, value: document })
    Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: Element })
    await copyShareText('result')
    assert.equal(copied, 'result')
    document.execCommand = () => false
    await assert.rejects(copyShareText('result'), /Clipboard copy was rejected/)
    assert.equal(removed, 2)
    assert.equal(restored, 2)
  } finally {
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
