import { useEffect, useRef, useState } from 'react'

const INITIAL_WORD = 'SHIFT'
const TRANSITION_DURATION_MS = 2_800
const COLUMN_STAGGER_MS = 45

export function AnimatedTitle({ words, onInitialAnimationComplete, interactive = true, spinRequest = 0 }: {
  words: string[]
  onInitialAnimationComplete?: () => void
  interactive?: boolean
  spinRequest?: number
}) {
  const [reelWords, setReelWords] = useState([INITIAL_WORD])
  const [isSpinning, setIsSpinning] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const isSpinningRef = useRef(false)
  const pendingSpinRef = useRef(false)
  const previousSpinRequest = useRef(spinRequest)
  const spinTimer = useRef<number | undefined>(undefined)
  const resetFrames = useRef<number[]>([])
  const finishSpinRef = useRef<(() => void) | null>(null)
  const spinRef = useRef<(initial: boolean) => void>(() => {})
  const onInitialAnimationCompleteRef = useRef(onInitialAnimationComplete)

  useEffect(() => {
    onInitialAnimationCompleteRef.current = onInitialAnimationComplete
  }, [onInitialAnimationComplete])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = () => setPrefersReducedMotion(preference.matches)
    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  useEffect(() => {
    const initialSpin = window.setTimeout(() => spinRef.current(true), 300)
    return () => window.clearTimeout(initialSpin)
  }, [])

  useEffect(() => () => {
    window.clearTimeout(spinTimer.current)
    resetFrames.current.forEach((frame) => window.cancelAnimationFrame(frame))
  }, [])

  function spin(initial = false) {
    if (isSpinningRef.current || prefersReducedMotion) {
      if (initial) onInitialAnimationCompleteRef.current?.()
      return
    }

    const availableWords = words.filter((word) => /^[A-Z]{5}$/.test(word) && word !== INITIAL_WORD)
    if (availableWords.length < 4) {
      if (initial) onInitialAnimationCompleteRef.current?.()
      return
    }

    const wordCount = Math.random() < 0.5 ? 4 : 5
    const randomWords: string[] = []
    for (let index = 0; index < wordCount; index++) {
      const selectedIndex = Math.floor(Math.random() * availableWords.length)
      randomWords.push(availableWords.splice(selectedIndex, 1)[0])
    }

    isSpinningRef.current = true
    setIsSpinning(true)
    setReelWords([INITIAL_WORD, ...randomWords, INITIAL_WORD])

    const finishSpin = () => {
      if (finishSpinRef.current !== finishSpin) return
      finishSpinRef.current = null
      window.clearTimeout(spinTimer.current)
      setIsResetting(true)
      setReelWords([INITIAL_WORD])
      resetFrames.current = [
        window.requestAnimationFrame(() => {
          resetFrames.current = [
            window.requestAnimationFrame(() => {
              setIsResetting(false)
              setIsSpinning(false)
              isSpinningRef.current = false
              resetFrames.current = []
              if (initial) onInitialAnimationCompleteRef.current?.()
              if (pendingSpinRef.current) {
                pendingSpinRef.current = false
                spinRef.current(false)
              }
            }),
          ]
        }),
      ]
    }
    finishSpinRef.current = finishSpin
    spinTimer.current = window.setTimeout(finishSpin, TRANSITION_DURATION_MS + COLUMN_STAGGER_MS * 4 + 500)
  }

  useEffect(() => {
    spinRef.current = spin
  })

  useEffect(() => {
    if (previousSpinRequest.current === spinRequest) return
    previousSpinRequest.current = spinRequest
    if (isSpinningRef.current) pendingSpinRef.current = true
    else spinRef.current(false)
  }, [spinRequest])

  const finalIndex = reelWords.length - 1

  return (
    <button
      aria-label="enSHIFTification. Click to spin"
      className="cursor-pointer select-none whitespace-nowrap bg-transparent p-0 text-inherit disabled:cursor-default"
      disabled={!interactive}
      onClick={() => spin()}
      style={{ fontFamily: '"Google Sans Code", monospace' }}
      title="Click to spin"
      type="button"
    >
      <span>en</span>
      {Array.from({ length: 5 }, (_, columnIndex) => (
        <span
          aria-hidden="true"
          className="relative shrink-0 overflow-hidden"
          key={columnIndex}
          style={{
            display: 'inline-block',
            width: '0.72em',
            minWidth: '0.72em',
            height: '1em',
            verticalAlign: '-0.08em',
          }}
        >
          <span
            className="absolute inset-x-0 top-0 flex flex-col"
            onTransitionEnd={(event) => {
              if (columnIndex === 4 && event.target === event.currentTarget && event.propertyName === 'transform') {
                finishSpinRef.current?.()
              }
            }}
            style={{
              transform: `translateY(-${finalIndex}em)`,
              transitionProperty: isResetting || prefersReducedMotion ? 'none' : 'transform',
              transitionDuration: `${TRANSITION_DURATION_MS}ms`,
              transitionTimingFunction: 'ease-in-out',
              transitionDelay: isSpinning && !isResetting
                ? `${columnIndex * COLUMN_STAGGER_MS}ms`
                : '0ms',
            }}
          >
            {reelWords.map((word, wordIndex) => (
              <span className="h-[1em] shrink-0 text-center leading-[1.2em]" key={wordIndex}>
                {word[columnIndex]}
              </span>
            ))}
          </span>
        </span>
      ))}
      <span>ification</span>
    </button>
  )
}
