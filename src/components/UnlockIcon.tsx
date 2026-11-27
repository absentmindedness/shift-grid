export function UnlockIcon({ className = 'h-[1em] w-[1em]' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" focusable="false" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 7.8-1.2M12 14.5v2" />
    </svg>
  )
}
