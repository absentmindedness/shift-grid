export function ShiftArrows({ modifier }: { modifier: number }) {
  const magnitude = Math.abs(modifier)

  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center gap-px leading-none text-black"
    >
      {modifier === 0 ? <span className="text-sm">=</span> : (
        <>
          {Array.from({ length: magnitude === 2 ? 2 : 1 }, (_, index) => (
            <svg
              className="h-[0.8em] w-[0.8em]"
              key={index}
              viewBox="0 0 10 10"
            >
              <path d={modifier > 0 ? 'M5 1 10 9H0Z' : 'M0 1h10L5 9Z'} fill="currentColor" />
            </svg>
          ))}
          {magnitude > 2 && <span>{magnitude}</span>}
        </>
      )}
    </span>
  )
}
