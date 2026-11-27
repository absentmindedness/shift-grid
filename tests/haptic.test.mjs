import assert from 'node:assert/strict'
import test from 'node:test'
import { playHaptic } from '../src/utils/haptics.ts'

test('haptics use shorter pulses for snaps than pickup and drop', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const pulses = []
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { vibrate: (duration) => { pulses.push(duration); return true } },
    })
    for (const event of ['ominoSnap', 'ominoPickup', 'ominoDrop', 'timerTick']) playHaptic(event)
    assert.equal(pulses.length, 4)
    assert.ok(pulses.every((pulse) => pulse > 0))
    assert.ok(pulses[0] < pulses[1])
    assert.ok(pulses[0] < pulses[2])
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  }
})

test('haptics do nothing on unsupported devices', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
    assert.doesNotThrow(() => playHaptic('ominoSnap'))
    delete globalThis.navigator
    assert.doesNotThrow(() => playHaptic('ominoSnap'))
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  }
})

test('haptic failures do not interrupt play and are reported once', async (context) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const warn = context.mock.method(console, 'warn', () => {})
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { vibrate: () => { throw new Error('device unavailable') } },
    })
    const haptics = await import('../src/utils/haptics.ts?failure-test')
    assert.doesNotThrow(() => haptics.playHaptic('ominoPickup'))
    assert.doesNotThrow(() => haptics.playHaptic('ominoDrop'))
    assert.equal(warn.mock.callCount(), 1)

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { vibrate: () => false },
    })
    const unavailable = await import('../src/utils/haptics.ts?unavailable-test')
    unavailable.playHaptic('timerTick')
    unavailable.playHaptic('timerTick')
    assert.equal(warn.mock.callCount(), 2)
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  }
})
