import { useEffect, useRef } from 'react'
import { ENABLE_ARCADE, LIVE_WORD_INDICATORS } from '../config'
import { UnlockIcon } from './UnlockIcon'

export function HowToPlayModal({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      aria-labelledby="how-to-play-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(92vw,28rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 text-slate-950 shadow-xl backdrop:bg-stone-950/80 backdrop:backdrop-blur-lg sm:p-6"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      ref={dialogRef}
    >
      <div className="flex items-center justify-between gap-3">
        <button tabIndex={-1} className="rounded px-2 text-2xl leading-none select-none" type="button">&nbsp;</button>
        <h2 className="text-xl font-bold w-full text-center" id="how-to-play-title">How to Play</h2>
        <button aria-label="Close how to play" className="rounded px-2 text-2xl leading-none" onClick={onClose} type="button">×</button>
      </div>
      <div className="mt-4 space-y-3 text-sm sm:text-base">
        <section>
          <h3 className="font-bold">1. Goal</h3>
          <p>Drag all Ominoes onto the grid to form 6 valid 5-letter words (3 across, 3 down).</p>
        </section>
        <section>
          <h3 className="font-bold">2. Shift</h3>
          <div aria-label="C plus 2 becomes E" className="my-2 flex items-center justify-center gap-3 font-bold">
            <span className="grid h-10 w-10 place-items-center rounded border-2 border-slate-900 bg-white text-xl">C</span>
            <span>+2</span><span aria-hidden="true">→</span>
            <span className="grid h-10 w-10 place-items-center rounded border-2 border-slate-900 bg-blue-200 text-xl">E</span>
          </div>
          <p>Z + 1 → A. Overlapping pieces stack their shifts.</p>
          <p>Word lights are green for valid words, amber for changed invalid words, and red for invalid words once all pieces are placed.</p>
          {!LIVE_WORD_INDICATORS && <p>The lights switch off while a piece is floating or being dragged.</p>}
        </section>
        <section>
          <h3 className="font-bold">3. Lock &amp; Score</h3>
          <p>Click <strong>Lock</strong> to commit a piece. You can only <strong>Unlock</strong> pieces in the reverse order that you locked them. In the daily puzzle, <strong>aim for 0 Unlocks</strong> <span aria-hidden="true">(<UnlockIcon className="inline-block h-[1em] w-[1em] align-[-0.125em]" />)</span>.</p>
          {ENABLE_ARCADE && <p><br/>Take a look at the Arcade section for some different kinds of challenge.</p>}
        </section>
      </div>
      <button autoFocus className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white" onClick={onClose} type="button">LET&apos;S PLAY</button>
    </dialog>
  )
}
