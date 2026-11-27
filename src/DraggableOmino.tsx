import { useDraggable } from '@dnd-kit/core'
import type { CSSProperties } from 'react'
import type { Omino } from './types'

interface OminoShapeProps {
  omino: Omino
  board?: boolean
  interactive?: boolean
  undoTarget?: boolean
  showModifier?: boolean
}

function OminoShape({ omino, board = false, interactive = false, undoTarget = false, showModifier = false }: OminoShapeProps) {
  const width = Math.max(...omino.cells.map((cell) => cell.x)) + 1
  const height = Math.max(...omino.cells.map((cell) => cell.y)) + 1
  const isOverlay = board && !interactive

  return (
    <span
      aria-hidden="true"
      className={`grid gap-1 ${board ? 'h-full w-full' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${width}, ${board ? 'minmax(0, 1fr)' : 'var(--tray-cell-size)'})`,
        gridTemplateRows: `repeat(${height}, ${board ? 'minmax(0, 1fr)' : 'var(--tray-cell-size)'})`,
      }}
    >
      {omino.cells.map((cell) => (
        <span
          className={`relative flex items-center justify-center ${interactive && !omino.isLocked
            ? "pointer-events-auto before:absolute before:-inset-[calc(0.125rem+1px)] before:content-['']"
            : 'pointer-events-none'} ${
            omino.isLocked
              ? 'border-2 border-solid border-slate-950 opacity-100 shadow-xl'
              : board
                ? isOverlay ? 'backdrop-blur-[0.5px] border-2 border-dashed border-slate-950 opacity-50' : ''
                : 'border-1 -m-0.5 border-solid border-slate-950/40 opacity-80'
          } ${isOverlay || board ? '' : omino.colorClass} ${undoTarget ? 'undo-target' : ''}`}
          key={`${cell.x}-${cell.y}`}
          data-omino-cell=""
          data-cell-x={cell.x}
          data-cell-y={cell.y}
          style={{ gridColumn: cell.x + 1, gridRow: cell.y + 1 }}
        >
          {board && interactive && !omino.isLocked && (
            <span className="pointer-events-none absolute inset-0.25 border-3 border-dashed border-black/50" />
          )}
          {isOverlay && <span className={`pointer-events-none absolute inset-0 opacity-40 ${omino.colorClass}`} />}
          {showModifier && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <svg className={`absolute scale-y-90 inset-0 h-full w-full text-black/20 ${isOverlay ? 'opacity-40' : ''}`} viewBox="0 0 100 100" preserveAspectRatio="none">
                <path d={omino.modifier > 0 ? 'M50 0 100 100H0Z' : 'M0 0h100L50 100Z'} fill="rgba(255,255,255,0.6)" />
              </svg>
              <span
                className={`relative font-bold tracking-tighter text-black/80 ${isOverlay ? 'scale-140 pr-0.5' : ''}`}
                style={{ fontFamily: '"Google Sans Code"', fontSize: isOverlay ? '1.5rem' : 'calc(var(--tray-cell-size) * 0.75)' }}
              >
                {(omino.modifier > 0 ? "+" : "-") + Math.abs(omino.modifier)}
              </span>
            </span>
          )}
        </span>
      ))}
    </span>
  )
}

export function OminoOverlay({ omino }: { omino: Omino }) {
  return (
    <div className="pointer-events-none h-full w-full">
      <OminoShape omino={omino} board showModifier />
    </div>
  )
}

export function DraggableOmino({
  omino,
  disabled = false,
  dimmed = false,
  undoTarget = false,
}: {
  omino: Omino
  disabled?: boolean
  dimmed?: boolean
  undoTarget?: boolean
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: omino.id,
    data: { omino },
    disabled: omino.isLocked || disabled,
  })
  const position = omino.boardPosition
  const board = position !== undefined
  const width = Math.max(...omino.cells.map((cell) => cell.x)) + 1
  const height = Math.max(...omino.cells.map((cell) => cell.y)) + 1
  const placement: CSSProperties = position
    ? {
        gridColumn: `${position.x + 1} / span ${width}`,
        gridRow: `${position.y + 1} / span ${height}`,
      }
    : {}
  const modifier = `${omino.modifier > 0 ? '+' : ''}${omino.modifier}`

  return (
    <div
      className={board ? `pointer-events-none ${!omino.isLocked ? 'z-[12]' : undoTarget ? 'z-[11]' : 'z-10'}` : undefined}
      style={placement}
    >
      <button
        {...attributes}
        {...listeners}
        ref={setNodeRef}
        aria-disabled={disabled || omino.isLocked}
        aria-label={`Omino ${omino.id}, modifier ${modifier}${omino.isLocked ? ', locked' : ''}${undoTarget ? ', next to undo' : ''}`}
        className={`pointer-events-none block touch-none ${
          omino.isLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        } ${
          board ? 'h-full w-full' : 'drop-shadow-[3px_8px_6px_rgba(15,23,42,0.45)]'
        } transition-[filter,opacity] duration-300 ease-in-out ${
          dimmed ? 'grayscale opacity-40' : ''
        } ${isDragging ? 'opacity-0' : ''}`}
        type="button"
      >
        <OminoShape omino={omino} board={board} interactive undoTarget={undoTarget} showModifier={!board} />
      </button>
    </div>
  )
}
