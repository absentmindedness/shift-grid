const HAPTIC_DURATION = {
  ominoSnap: 5,
  ominoPickup: 15,
  ominoDrop: 15,
  timerTick: 8,
} as const

let failureReported = false

export function playHaptic(event: keyof typeof HAPTIC_DURATION): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return

  try {
    if (navigator.vibrate(HAPTIC_DURATION[event])) return
    if (!failureReported) console.warn('Haptic feedback was not available')
  } catch (error) {
    if (!failureReported) console.warn('Haptic feedback failed:', error)
  }
  failureReported = true
}
