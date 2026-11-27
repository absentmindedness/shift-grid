const OMINO_EMOJI: Record<string, string> = {
  'bg-red-400': '🟥',
  'bg-blue-400': '🟦',
  'bg-green-400': '🟩',
  'bg-amber-400': '🟨',
  'bg-purple-400': '🟪',
  'bg-orange-400': '🟧',
}

export const UNLOCK_EMOJI = '🔓'
export const DAILY_HISTORY_SYMBOLS = new Set([...Object.values(OMINO_EMOJI), UNLOCK_EMOJI])
export const GAME_URL = "https://absentmindedness.itch.io/enshiftification";

export function getOminoEmoji(colorClass: string): string {
  if (!Object.hasOwn(OMINO_EMOJI, colorClass)) throw new Error(`Unknown omino color: ${colorClass}`)
  return OMINO_EMOJI[colorClass]
}

export function formatDailyShareText({ utcDate, unlocks, history }: {
  utcDate: string
  unlocks: number
  history: readonly string[] | null
}): string {
  return [
    `enSHIFTification · Daily (${utcDate})`,
    `${unlocks === 0 ? '✨ Clean Sweep' : '✅ Solved'} · 🔓 ${unlocks}`,
    history === null ? 'Timeline unavailable' : history.join(''),
    '',
    GAME_URL,
  ].join('\n')
}

export function formatArcadeShareText({ modeTitle, score, boardsCleared }: {
  modeTitle: string
  score: number
  boardsCleared: number
}): string {
  const boards = boardsCleared > 10 ? `🟩×${boardsCleared}` : '🟩'.repeat(boardsCleared)
  return [
    `enSHIFTification · ${modeTitle}`,
    `🏆 ${score} pts · ${boardsCleared} Boards Cleared`,
    boards,
    '',
    GAME_URL,
  ].join('\n')
}

export async function copyShareText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Clipboard access may be blocked in an embedded frame.
    }
  }

  const previousFocus = document.activeElement
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  const container = document.querySelector('dialog[open]') ?? document.body
  container.appendChild(textarea)
  try {
    textarea.select()
    if (!document.execCommand('copy')) throw new Error('Clipboard copy was rejected')
  } finally {
    textarea.remove()
    if (previousFocus instanceof HTMLElement) previousFocus.focus()
  }
}
