import type { ArcadeModeConfig } from '../config.ts'

export function scoreRushLock(
  words: string[],
  dictionary: Set<string>,
  scoredWords: Set<string>,
): { newWords: string[]; newWordIndices: number[]; boardCleared: boolean; points: number } {
  const validWords = words.filter((word) => dictionary.has(word))
  const newWords = [...new Set(validWords.filter((word) => !scoredWords.has(word)))]
  const newWordIndices = newWords.map((word) => words.indexOf(word))
  const boardCleared = validWords.length === 6
  return { newWords, newWordIndices, boardCleared, points: newWords.length + (boardCleared ? 10 : 0) }
}

export function scoreArcadeTimeBonus(
  result: Pick<ReturnType<typeof scoreRushLock>, 'newWords' | 'boardCleared'>,
  bonus: ArcadeModeConfig['timeBonus'],
  status: 'playing' | 'final-board',
): number {
  if (!bonus || status !== 'playing') return 0
  return result.newWords.length * bonus.perWord + (result.boardCleared ? bonus.perBoard : 0)
}

