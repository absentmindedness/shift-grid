import { useEffect, useRef, useState } from 'react'
import { copyShareText } from '../utils/shareResult'

export function CopyResultButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (timer.current !== null) clearTimeout(timer.current)
    }
  }, [])

  async function copy() {
    if (timer.current !== null) clearTimeout(timer.current)
    setCopied(false)
    setError(null)
    try {
      await copyShareText(text)
      if (!mounted.current) return
      setCopied(true)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      if (!mounted.current) return
      setError(`Could not copy result: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return (
    <span className="inline-flex flex-col items-center">
      <button
        aria-live="polite"
        className="rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-semibold text-slate-950"
        onClick={copy}
        type="button"
      >
        {copied ? 'Copied!' : 'Copy Result'}
      </button>
      {error && <span className="text-xs text-red-700" role="alert">{error}</span>}
    </span>
  )
}
