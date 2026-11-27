import { SOUND_CONFIG } from '../soundConfig.ts'
import type { SoundEvent } from '../soundConfig.ts'

const MUTE_KEY = 'enshiftification_muted'
const buffers = new Map<string, AudioBuffer | null>()
const pending = new Map<string, Promise<AudioBuffer | null>>()
const activeSources = new Set<AudioBufferSourceNode>()
const reported = new Set<string>()
let context: AudioContext | null = null
let resumePending: Promise<void> | null = null
let muted: boolean | undefined
let muteVersion = 0

function warnOnce(key: string, error: unknown) {
  if (reported.has(key)) return
  reported.add(key)
  console.warn(`Sound ${key}:`, error)
}

export function getMuted(): boolean {
  if (muted === undefined) {
    const stored = localStorage.getItem(MUTE_KEY)
    if (stored !== null && stored !== 'true' && stored !== 'false') {
      throw new Error('Stored sound preference is invalid')
    }
    muted = stored === 'true'
  }
  return muted
}

export function setMuted(value: boolean): void {
  localStorage.setItem(MUTE_KEY, String(value))
  muted = value
  if (value) {
    muteVersion++
    for (const source of activeSources) {
      try {
        source.stop()
      } catch (error) {
        warnOnce('stopping playback failed', error)
      }
    }
    activeSources.clear()
  }
}

export function toggleMute(): boolean {
  const next = !getMuted()
  setMuted(next)
  return next
}

function getContext(): AudioContext | null {
  try {
    if (!context) context = new AudioContext()
    if (context.state === 'closed') throw new Error('Audio context is closed')
    if (context.state === 'suspended' && !resumePending) {
      resumePending = context.resume()
        .catch((error: unknown) => warnOnce('resume failed', error))
        .finally(() => { resumePending = null })
    }
    return context
  } catch (error) {
    warnOnce('initialization failed', error)
    return null
  }
}

function loadBuffer(ctx: AudioContext, file: string): Promise<AudioBuffer | null> {
  if (buffers.has(file)) return Promise.resolve(buffers.get(file) ?? null)
  const existing = pending.get(file)
  if (existing) return existing
  const request = fetch(`${import.meta.env.BASE_URL}sounds/${encodeURIComponent(file)}`)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${file}`)
      return response.arrayBuffer()
    })
    .then((data) => ctx.decodeAudioData(data))
    .catch((error: unknown) => {
      warnOnce(`failed to load ${file}`, error)
      return null
    })
    .then((buffer) => {
      buffers.set(file, buffer)
      pending.delete(file)
      return buffer
    })
  pending.set(file, request)
  return request
}

export function preloadConfiguredSounds(): void {
  const ctx = getContext()
  if (!ctx) return
  const files = new Set(Object.values(SOUND_CONFIG).map((entry) => entry.file).filter((file) => file !== null))
  for (const file of files) void loadBuffer(ctx, file)
}

function startSound(ctx: AudioContext, buffer: AudioBuffer, event: SoundEvent) {
  try {
    const entry = SOUND_CONFIG[event]
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = buffer
    source.playbackRate.value = entry.pitchShift + (Math.random() * 2 - 1) * entry.pitchJitter
    gain.gain.value = entry.volume
    source.connect(gain)
    gain.connect(ctx.destination)
    source.onended = () => {
      activeSources.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    source.start(0)
    activeSources.add(source)
  } catch (error) {
    warnOnce(`playback failed for ${event}`, error)
  }
}

export function playSound(event: SoundEvent): void {
  const entry = SOUND_CONFIG[event]
  if (entry.file === null) return
  try {
    if (getMuted()) return
  } catch (error) {
    warnOnce('preference unavailable', error)
    return
  }
  const ctx = getContext()
  if (!ctx) return
  const buffer = buffers.get(entry.file)
  if (buffer) {
    startSound(ctx, buffer, event)
  } else if (!buffers.has(entry.file)) {
    const version = muteVersion
    void loadBuffer(ctx, entry.file).then((loaded) => {
      if (loaded && !muted && version === muteVersion) startSound(ctx, loaded, event)
    })
  }
}
