import type { CSSProperties } from 'react'

const CONFETTI_COLORS = [
  '#fca5a5', // red
  '#93c5fd', // blue
  '#86efac', // green
  '#fb923c', // orange
  '#fcd34d', // amber
  '#d8b4fe', // purple
  '#34d399', // emerald
  '#fb7185', // rose
]

const CONFETTI_COUNT = 44

interface ConfettiPiece {
  id: number
  color: string
  width: number
  height: number
  borderRadius: string
  cx: string
  cyPeak: string
  cyFall: string
  duration: string
  delay: string
  spinDuration: string
  rx: number
  ry: number
}

// Deterministic golden-angle spread so each burst fans out evenly with organic variety.
const CONFETTI_PIECES: ConfettiPiece[] = Array.from({ length: CONFETTI_COUNT }, (_, index) => {
  const ratio = (index + 0.5) / CONFETTI_COUNT
  const spread = ((index * 17) % CONFETTI_COUNT) / CONFETTI_COUNT
  const side = index % 2 === 0 ? 1 : -1
  const horizontal = side * (6 + ratio * 38 + (spread - 0.5) * 6)
  const peak = -(14 + ((index * 29) % 26))
  const fall = 26 + ((index * 13) % 34)
  const shape = index % 3
  const width = shape === 0 ? 10 : shape === 1 ? 8 : 6
  const height = shape === 0 ? 6 : shape === 1 ? 8 : 14
  return {
    id: index,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    width,
    height,
    borderRadius: shape === 1 ? '2px' : '1px',
    cx: `${horizontal.toFixed(1)}vmin`,
    cyPeak: `${peak.toFixed(1)}vmin`,
    cyFall: `${fall.toFixed(1)}vmin`,
    duration: `${(1.9 + (index % 7) * 0.14).toFixed(2)}s`,
    delay: `${((index % 5) * 0.035).toFixed(3)}s`,
    spinDuration: `${(0.55 + (index % 6) * 0.12).toFixed(2)}s`,
    rx: Number((0.4 + ((index * 7) % 10) * 0.1).toFixed(2)),
    ry: Number((0.4 + ((index * 11) % 10) * 0.1).toFixed(2)),
  }
})

export function PerfectCelebration({ label = 'Perfect!', origin, onComplete }: {
  label?: string
  origin?: { x: number; y: number }
  onComplete: () => void
}) {
  const position = origin ? { left: origin.x, top: origin.y } : { left: '50%', top: '50%' }
  const isLongLabel = label.length > 10
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div
        className="perfect-confetti-layer absolute"
        style={position}
      >
        {CONFETTI_PIECES.map((piece) => (
          <span
            className="perfect-confetti-x absolute left-0 top-0"
            key={piece.id}
            style={{
              '--cx': piece.cx,
              '--dur': piece.duration,
              '--delay': piece.delay,
            } as CSSProperties}
          >
            <span
              className="perfect-confetti-y block"
              style={{
                '--cy-peak': piece.cyPeak,
                '--cy-fall': piece.cyFall,
                '--dur': piece.duration,
                '--delay': piece.delay,
              } as CSSProperties}
            >
              <span
                className="perfect-confetti-piece block shadow-xs"
                style={{
                  width: piece.width,
                  height: piece.height,
                  borderRadius: piece.borderRadius,
                  backgroundColor: piece.color,
                  '--spin-dur': piece.spinDuration,
                  '--rx': piece.rx,
                  '--ry': piece.ry,
                } as CSSProperties}
              />
            </span>
          </span>
        ))}
      </div>
      <span
        className={`perfect-pop absolute text-center text-amber-300 ${isLongLabel ? 'max-w-[min(80vw,28rem)] leading-tight' : 'whitespace-nowrap'}`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) onComplete()
        }}
        style={{
          ...position,
          fontSize: isLongLabel ? 'clamp(1.25rem, 4.2vw, 2.25rem)' : 'clamp(1.75rem, 6vw, 2.75rem)',
        }}
      >
        <span className="perfect-wobble">{label}</span>
      </span>
    </div>
  )
}
