import { useDroppable } from '@dnd-kit/core'
import { LetterReel } from './LetterReel'
import { ShiftArrows } from './ShiftArrows'
import type { GridCell } from './types'
import type { OutlineEdges } from './utils/drag'
import { shiftLetter } from './utils/engine'
import { getCellBackground } from './utils/color'

interface DroppableCellProps {
  cell: GridCell
  colors?: string[]
  currentModifier: number | null
  previewOutline?: { edges: OutlineEdges; colorClass: string }
}

export function DroppableCell({ cell, colors = [], currentModifier, previewOutline }: DroppableCellProps) {
  const { setNodeRef } = useDroppable({
    id: cell.id,
    data: { x: cell.x, y: cell.y },
  })
  const letter = shiftLetter(cell.baseLetter, cell.isBlackSquare ? 0 : currentModifier ?? 0)
  const coverage = currentModifier === null ? '' : `, covered, net modifier ${currentModifier}`
  const background = getCellBackground(colors)

  return (
    <div
      aria-label={
        cell.isBlackSquare
          ? `Blank square, row ${cell.y + 1}, column ${cell.x + 1}${coverage}`
          : `${letter}, row ${cell.y + 1}, column ${cell.x + 1}${coverage}`
      }
      className={`relative flex items-center justify-center border font-bold ${
        cell.isBlackSquare
          ? 'border-black bg-black'
          : 'border-slate-950 bg-white'
      }`}
      role="gridcell"
      style={{
        gridColumn: cell.x + 1,
        gridRow: cell.y + 1,
        width: 'var(--cell-size)',
        height: 'var(--cell-size)',
        fontSize: 'calc(var(--cell-size) * 0.48)',
        ...(!cell.isBlackSquare && background ? { background } : {}),
      }}
    >
      <span
        ref={setNodeRef}
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[calc(0.125rem+1px)]"
      />
      {!cell.isBlackSquare && (
        <LetterReel baseLetter={cell.baseLetter} currentModifier={currentModifier ?? 0} />
      )}
      {/* Opaque black hides the drag overlay tint; the colour bands show through at reduced opacity. */}
      {cell.isBlackSquare  && currentModifier !== null && (
        <span aria-hidden="true" className="pointer-events-none absolute -inset-px z-0 bg-black">
          <span className="absolute inset-0.25 opacity-40" style={{ background }} />
        </span>
      )}
      {!cell.isBlackSquare && currentModifier !== null && (
        <>
          {currentModifier >= 0 && (
            <span className="pointer-events-none absolute top-0 left-0 z-30 px-1.25 text-xs font-bold">
              <ShiftArrows modifier={currentModifier} />
            </span>
          )}
          {currentModifier <= 0 && (
            <span className="pointer-events-none absolute right-0 bottom-0 z-30 px-1.25 text-xs font-bold">
              <ShiftArrows modifier={currentModifier} />
            </span>
          )}
        </>
      )}
      {previewOutline && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[calc(0.125rem+1px)] z-[60]"
          data-preview-outline=""
        >
          {previewOutline.edges.top && <span className={`absolute top-0 right-0 left-0 h-[2px] ${previewOutline.colorClass}`} />}
          {previewOutline.edges.right && <span className={`absolute top-0 right-0 bottom-0 w-[2px] ${previewOutline.colorClass}`} />}
          {previewOutline.edges.bottom && <span className={`absolute right-0 bottom-0 left-0 h-[2px] ${previewOutline.colorClass}`} />}
          {previewOutline.edges.left && <span className={`absolute top-0 bottom-0 left-0 w-[2px] ${previewOutline.colorClass}`} />}
        </span>
      )}
    </div>
  )
}
