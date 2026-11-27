import { useEffect, useRef, useState } from 'react'

const ALPHABET = 'ZYXWVUTSRQPONMLKJIHGFEDCBA'
const REEL_STRIP = ALPHABET.repeat(5).split('')
const CENTER_Z = ALPHABET.length * 2
// Restore the size during the second half of the scroll.
const RESTORE_DELAY_MS = 400

export function LetterReel({
  baseLetter,
  currentModifier = 0,
}: {
  baseLetter: string
  currentModifier?: number
}) {
  const [isAnimating, setIsAnimating] = useState(false)
  const restoreTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(restoreTimer.current), [])

  function startAnimating() {
    window.clearTimeout(restoreTimer.current)
    setIsAnimating(true)
    restoreTimer.current = window.setTimeout(() => setIsAnimating(false), RESTORE_DELAY_MS)
  }

  function stopAnimating() {
    window.clearTimeout(restoreTimer.current)
    setIsAnimating(false)
  }

  const baseIndex = CENTER_Z + 'Z'.charCodeAt(0) - baseLetter.charCodeAt(0)
  const rawIndex = baseIndex - currentModifier
  const targetIndex = rawIndex >= 0 && rawIndex < REEL_STRIP.length
    ? rawIndex
    : baseIndex - currentModifier % ALPHABET.length

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 z-20 flex w-full -translate-y-1/2 justify-center overflow-hidden text-black transition-[height] duration-200 ease-in-out motion-reduce:transition-none ${
        isAnimating ? 'h-full' : 'h-[1em]'
      }`}
    >
      {/* Keep the reel on the same rendering layer after scaling finishes. */}
      <span
        className={`absolute top-1/2 flex w-full origin-top justify-center transition-transform duration-400 ease-[cubic-bezier(0.42,0,0.58,1)] motion-safe:will-change-[scale] motion-reduce:transition-none ${
          isAnimating ? 'scale-[0.75]' : 'scale-120'
        }`}
      >
        <span
          className="absolute top-0 flex flex-col transition-transform duration-800 ease-in-out motion-reduce:transition-none"
          onTransitionRun={startAnimating}
          onTransitionEnd={stopAnimating}
          onTransitionCancel={stopAnimating}
          style={{ transform: `translateY(calc(-100% / ${REEL_STRIP.length} * ${targetIndex + 0.5}))` }}
        >
          {REEL_STRIP.map((letter, index) => (
            <span className="h-[1em] shrink-0 text-center leading-none" key={index}>{letter}</span>
          ))}
        </span>
      </span>
    </span>
  )
}
