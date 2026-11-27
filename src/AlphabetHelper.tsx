const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const STRIP = ['X', 'Y', 'Z', ...ALPHABET.split(''), 'A', 'B', 'C']

export function AlphabetHelper({ activeLetter }: { activeLetter: string | null }) {
  const centerIndex = activeLetter ? activeLetter.charCodeAt(0) - 65 + 3 : null

  return (
    <div
      aria-label="Alphabet reference: X Y Z, A through Z, A B C."
      className="flex w-full items-center justify-between font-mono font-semibold leading-none tracking-tight whitespace-nowrap"
      role="img"
      style={{ fontFamily: '"Google Sans Code", monospace', fontSize: 'calc(100cqw / 21)' }}
    >
      {STRIP.map((letter, index) => {
        const diff = centerIndex !== null ? index - centerIndex : null
        const distance = diff !== null ? Math.abs(diff) : null
        const isBookend = index < 3 || index > 28

        let stateClass = isBookend
          ? 'text-gray-400 scale-90'
          : 'text-gray-600 scale-95'

        if (distance === 0) {
          stateClass = 'text-black scale-150 -translate-y-0.25'
        } else if (distance === 1) {
          stateClass = `text-gray-900 scale-135 ${diff! < 0 ? '-translate-x-[0.18em]' : 'translate-x-[0.18em]'}`
        } else if (distance === 2) {
          stateClass = `text-gray-900 scale-115 ${diff! < 0 ? '-translate-x-[0.24em]' : 'translate-x-[0.24em]'}`
        } else if (distance === 3) {
          stateClass = `${isBookend ? 'text-gray-400' : 'text-gray-600'} scale-95 ${
            diff! < 0 ? '-translate-x-[0.12em]' : 'translate-x-[0.12em]'
          }`
        }

        return (
          <span
            aria-hidden="true"
            className={`inline-block min-w-0 flex-1 origin-center text-center transition-[scale,translate,color] duration-300 ease-out will-change-[scale,translate] transform-gpu [backface-visibility:hidden] ${
              index === 3 || index === 29 ? 'border-l border-gray-200' : ''
            } ${stateClass}`}
            key={index}
          >
            {letter}
          </span>
        )
      })}
    </div>
  )
}