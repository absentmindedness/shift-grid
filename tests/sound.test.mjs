import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import { SOUND_CONFIG } from '../src/soundConfig.ts'

test('configured sound files exist and contain WAV data', async () => {
  for (const { file } of Object.values(SOUND_CONFIG)) {
    if (file === null) continue
    const url = new URL(`../public/sounds/${encodeURIComponent(file)}`, import.meta.url)
    await access(url)
    const bytes = await readFile(url)
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', file)
    assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', file)
  }
})

test('mute preference persists, and muted or unmapped events do not initialize audio', async () => {
  const originals = Object.fromEntries(['localStorage', 'AudioContext'].map((key) =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  const values = new Map()
  let contexts = 0
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
    Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: class { constructor() { contexts++ } } })
    const sound = await import('../src/utils/soundManager.ts?mute-test')
    assert.equal(sound.getMuted(), false)
    sound.playSound('ominoPickup')
    assert.equal(contexts, 0)
    assert.equal(sound.toggleMute(), true)
    assert.equal(values.get('enshiftification_muted'), 'true')
    sound.playSound('uiClick')
    assert.equal(contexts, 0)
    const reloaded = await import('../src/utils/soundManager.ts?reload-test')
    assert.equal(reloaded.getMuted(), true)
    assert.equal(reloaded.toggleMute(), false)
    assert.equal(values.get('enshiftification_muted'), 'false')
    storage.setItem = () => { throw new Error('storage unavailable') }
    assert.throws(() => reloaded.toggleMute(), /storage unavailable/)
    assert.equal(reloaded.getMuted(), false)
  } finally {
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
