import {
  DndContext,
  DragOverlay,
  PointerSensor,
  defaultAnnouncements,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent, DragOverEvent, DragStartEvent, Modifier } from '@dnd-kit/core'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlphabetHelper } from './AlphabetHelper'
import { AnimatedTitle } from './components/AnimatedTitle'
import { CopyResultButton } from './components/CopyResultButton'
import { HowToPlayModal } from './components/HowToPlayModal'
import { PerfectCelebration } from './components/PerfectCelebration'
import { UnlockIcon } from './components/UnlockIcon'
import { DraggableOmino, OminoOverlay } from './DraggableOmino'
import { DroppableCell } from './DroppableCell'
import type { GridCell, Omino, Position, Puzzle } from './types'
import { fitsBoard, recallOmino, shiftLetter, undoLastLock } from './utils/engine'
import { getDragGeometry, getDropAnchor, getPreviewOutlines } from './utils/drag'
import type { DragGeometry } from './utils/drag'
import { ARCADE_MODES, DAILY_MIN_OVERLAPPING_CELLS, DAILY_MIN_TRIPLE_OVERLAPPING_CELLS, DAILY_MIN_ZIPF, DAILY_OMINO_COUNT, DICTIONARY_LOCALE, ENABLE_ARCADE, getArcadeOminoCount, LIVE_WORD_INDICATORS, MAX_RARE_LETTERS, MIN_MULTI_OMINO_WORDS, MIN_RARE_LETTERS, MIN_SHIFTED_CELLS } from './config'
import { extractWords, getBoardCoverage, getBoardShifts, getCurrentBoardView, getWordStatuses, isWinningBoard, parseWordList } from './utils/validation'
import type { WordStatus } from './utils/validation'
import { getButtonColor, getOminoColor, getPaleColor } from './utils/color'
import { formatDailyDate, utcDate } from './utils/date'
import { arcadeBestKey, getLockedPlacements, readArcadeBest, readDailyProgress, restoreLockedPlacements } from './utils/gameStorage'
import type { DailySavedState } from './utils/gameStorage'
import { scoreArcadeTimeBonus, scoreRushLock } from './utils/rushScoring'
import { GENERATOR_VERSION } from './utils/puzzleGenerator'
import { formatArcadeShareText, formatDailyShareText, getOminoEmoji, UNLOCK_EMOJI } from './utils/shareResult'
import { getMuted, playSound, preloadConfiguredSounds, toggleMute } from './utils/soundManager'
import { playHaptic } from './utils/haptics'
import type { PuzzleRequest, PuzzleResponse } from './workers/puzzleWorker'

const dictionaryFiles = import.meta.glob<string>('./data/*_5_letters.dic', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const DICTIONARY = parseWordList(dictionaryFiles[`./data/${DICTIONARY_LOCALE}_5_letters.dic`])
const titleWordFiles = import.meta.glob<string[]>('./data/*_title_words.json', {
  import: 'default',
  eager: true,
})
const TITLE_WORDS = titleWordFiles[`./data/${DICTIONARY_LOCALE}_title_words.json`]

type Mode = 'daily' | 'arcade'
type RushStatus = 'idle' | 'playing' | 'final-board' | 'finished'
type EndRunConfirm = null | { kind: 'end-run' } | { kind: 'switch-daily'; debug: boolean }
type BoardState = { puzzle: Puzzle; ominoes: Omino[]; lockedSequence: string[] }
type RequestSlot = { id: string; worker: Worker }
const SEEN_HELP_KEY = 'enshiftification_seen_help'
const ARCADE_TRAY_MIN_HEIGHT = 'calc(4 * var(--tray-cell-size) + 12px + 2 * var(--tray-padding) + 2px)'


// Slot positions on the desktop tray circle, as unit-circle coordinates.
// Two and four pieces start off-axis so four sit in the corners of a square.
// --ox/--oy shift the piece, in cells, so its centre of mass (not its bounding box) lands on the ring.
function getTraySlotStyle(omino: Omino, index: number, count: number): CSSProperties {
  const width = Math.max(...omino.cells.map((cell) => cell.x)) + 1
  const height = Math.max(...omino.cells.map((cell) => cell.y)) + 1
  const meanX = omino.cells.reduce((total, cell) => total + cell.x, 0) / omino.cells.length
  const meanY = omino.cells.reduce((total, cell) => total + cell.y, 0) / omino.cells.length
  const centre = {
    '--ox': (width - 1) / 2 - meanX,
    '--oy': (height - 1) / 2 - meanY,
    '--hw': width / 2 + Math.abs((width - 1) / 2 - meanX),
    '--hh': height / 2 + Math.abs((height - 1) / 2 - meanY),
  }
  if (count === 1) return { ...centre, '--cx': 0, '--cy': 0, '--ext': 0 } as CSSProperties
  const degrees = (count === 2 || count === 4 ? -90 - 180 / count : -90) + (360 * index) / count
  const radians = (degrees * Math.PI) / 180
  const cx = Math.cos(radians)
  const cy = Math.sin(radians)
  return {
    ...centre,
    '--cx': cx.toFixed(4),
    '--cy': cy.toFixed(4),
    // Half the piece's bounding box along its direction from the centre, in cells.
    '--ext': (Math.abs(cx) * width / 2 + Math.abs(cy) * height / 2).toFixed(3),
  } as CSSProperties
}

function newBoard(puzzle: Puzzle): BoardState {
  return { puzzle, ominoes: puzzle.ominoes, lockedSequence: [] }
}

function formatTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function App() {
  const [date, setDate] = useState(utcDate)
  const dailySeed = `${date}-v${GENERATOR_VERSION}-${DICTIONARY_LOCALE}`
  const [debugDailySeed, setDebugDailySeed] = useState<string | null>(null)
  const heldLeftModifiers = useRef(new Set<string>())
  const [saved] = useState(() => {
    let daily = null
    const bests: Record<string, number> = {}
    const errors: string[] = []
    let showHelp = true
    let soundMuted = true
    try {
      soundMuted = getMuted()
    } catch (error) {
      errors.push(`Could not read sound preference: ${error instanceof Error ? error.message : String(error)}`)
    }
    try {
      showHelp = localStorage.getItem(SEEN_HELP_KEY) === null
    } catch (error) {
      errors.push(`Could not read help preference: ${error instanceof Error ? error.message : String(error)}`)
    }
    try {
      daily = readDailyProgress(localStorage, dailySeed)
    } catch (error) {
      errors.push(`Could not read Daily result: ${error instanceof Error ? error.message : String(error)}`)
    }
    for (const arcadeMode of ENABLE_ARCADE ? ARCADE_MODES : []) {
      try {
        bests[arcadeMode.id] = readArcadeBest(localStorage, arcadeMode.id)
      } catch (error) {
        errors.push(`Could not read ${arcadeMode.title} best: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    return { daily, bests, showHelp, soundMuted, error: errors.length > 0 ? errors.join('. ') : null }
  })
  const [storageError, setStorageError] = useState<string | null>(saved.error)
  const [mode, setMode] = useState<Mode>('daily')
  const modeRef = useRef<Mode>('daily')
  const [selectedArcadeModeId, setSelectedArcadeModeId] = useState<string | null>(null)
  const activeMode = ARCADE_MODES.find((entry) => entry.id === selectedArcadeModeId)
  const activeModeRef = useRef(activeMode)
  const [dailyBoard, setDailyBoard] = useState<BoardState | null>(null)
  const [dailyUndos, setDailyUndos] = useState(saved.daily?.unlocks ?? 0)
  const dailyUndosRef = useRef(saved.daily?.unlocks ?? 0)
  const [dailyHistory, setDailyHistory] = useState<string[]>(saved.daily?.history ?? [])
  const dailyHistoryRef = useRef<string[]>(saved.daily?.history ?? [])
  const [dailyHistoryAvailable, setDailyHistoryAvailable] = useState(!saved.daily || saved.daily.history !== undefined)
  const [dailySolved, setDailySolved] = useState(saved.daily?.solved ?? false)
  const [showHelp, setShowHelp] = useState(saved.showHelp)
  const [soundMuted, setSoundMuted] = useState(saved.soundMuted)
  const [dailyLoading, setDailyLoading] = useState(true)
  const [dailyError, setDailyError] = useState<string | null>(null)
  const [titleReady, setTitleReady] = useState(false)
  const [titlePauseFinished, setTitlePauseFinished] = useState(false)
  const [initialDailySettled, setInitialDailySettled] = useState(false)
  const [arcadeEntry, setArcadeEntry] = useState(false)
  const [arcadeTitleReady, setArcadeTitleReady] = useState(false)
  const [arcadeTitlePauseFinished, setArcadeTitlePauseFinished] = useState(false)
  const [arcadeFirstSettled, setArcadeFirstSettled] = useState(false)
  const [rushBoard, setRushBoard] = useState<BoardState | null>(null)
  const [rushStatus, setRushStatus] = useState<RushStatus>('idle')
  const rushStatusRef = useRef<RushStatus>('idle')
  const [timeLeft, setTimeLeft] = useState(0)
  const deadlineRef = useRef(0)
  const lastTimerTick = useRef<number | null>(null)
  const pausedAtRef = useRef<number | null>(null)
  const pauseReasonsRef = useRef(new Set<'modal' | 'generating'>())
  const [endRunConfirm, setEndRunConfirm] = useState<EndRunConfirm>(null)
  const isConfirmingEndRun = endRunConfirm !== null
  const [timeBonus, setTimeBonus] = useState<{ id: number; seconds: number } | null>(null)
  const bonusId = useRef(0)
  const [rushScore, setRushScore] = useState(0)
  const rushScoreRef = useRef(0)
  const [rushBoardsSolved, setRushBoardsSolved] = useState(0)
  const rushBoardsSolvedRef = useRef(0)
  const scoredWordsRef = useRef(new Set<string>())
  const [rushCompleting, setRushCompleting] = useState(false)
  const [showRushResult, setShowRushResult] = useState(false)
  const [rushNewBest, setRushNewBest] = useState(false)
  const [showNewBestCelebration, setShowNewBestCelebration] = useState(false)
  const autoStartRush = useRef(false)
  const [arcadeBests, setArcadeBests] = useState(saved.bests)
  const arcadeBestsRef = useRef(saved.bests)
  const [rushLoading, setRushLoading] = useState(false)
  const [rushError, setRushError] = useState<string | null>(null)
  const [waitingForNext, setWaitingForNext] = useState(false)
  const nextRushPuzzle = useRef<Puzzle | null>(null)
  const pendingRushOminoCountRef = useRef<number | null>(null)
  const lastRushBoardNumberRef = useRef(1)
  const awaitingNext = useRef(false)
  const clearedPending = useRef(false)
  const beatFinished = useRef(false)
  const beatTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requests = useRef<Partial<Record<Mode, RequestSlot>>>({})
  const requestCounter = useRef(0)

  useEffect(() => {
    const held = heldLeftModifiers.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'ShiftLeft' || event.code === 'ControlLeft') held.add(event.code)
    }
    const onKeyUp = (event: KeyboardEvent) => held.delete(event.code)
    const clear = () => held.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clear)
      clear()
    }
  }, [])

  useEffect(() => {
    function unlockAudio() {
      document.removeEventListener('pointerdown', unlockAudio, true)
      document.removeEventListener('keydown', unlockAudio, true)
      preloadConfiguredSounds()
    }
    document.addEventListener('pointerdown', unlockAudio, true)
    document.addEventListener('keydown', unlockAudio, true)
    return () => {
      document.removeEventListener('pointerdown', unlockAudio, true)
      document.removeEventListener('keydown', unlockAudio, true)
    }
  }, [])

  const cancelRequest = useCallback((slot: Mode) => {
    requests.current[slot]?.worker.terminate()
    delete requests.current[slot]
    if (slot === 'arcade') pendingRushOminoCountRef.current = null
  }, [])

  const requestPuzzle = useCallback((
    slot: Mode,
    request: Omit<PuzzleRequest, 'requestId'>,
    onSuccess: (puzzle: Puzzle) => void,
    onError: (message: string) => void,
  ) => {
    if (requests.current[slot]) return
    const requestId = `${slot}-${++requestCounter.current}`
    let worker: Worker
    try {
      worker = new Worker(new URL('./workers/puzzleWorker.ts', import.meta.url), { type: 'module' })
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error))
      return
    }
    requests.current[slot] = { id: requestId, worker }
    const finish = () => {
      if (requests.current[slot]?.id !== requestId) return false
      worker.terminate()
      delete requests.current[slot]
      return true
    }
    worker.onmessage = (event: MessageEvent<PuzzleResponse>) => {
      if (!finish()) return
      if (event.data.requestId !== requestId) {
        onError('Puzzle worker returned an unexpected request ID')
        return
      }
      if (event.data.ok) {
        onSuccess(event.data.puzzle)
      } else {
        onError(event.data.error)
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      if (finish()) onError(`Puzzle worker failed: ${event.message || 'Unable to load or run the worker'}`)
    }
    worker.onmessageerror = () => {
      if (finish()) onError('Puzzle worker returned an unreadable message')
    }
    try {
      worker.postMessage({ ...request, requestId } satisfies PuzzleRequest)
    } catch (error) {
      if (finish()) onError(error instanceof Error ? error.message : String(error))
    }
  }, [])

  const requestDaily = useCallback(() => {
    setDailyLoading(true)
    setDailyError(null)
    requestPuzzle('daily', { date, seed: debugDailySeed ?? dailySeed, ominoCount: DAILY_OMINO_COUNT, minZipf: DAILY_MIN_ZIPF, minOverlappingCells: DAILY_MIN_OVERLAPPING_CELLS, minTripleOverlappingCells: DAILY_MIN_TRIPLE_OVERLAPPING_CELLS, minMultiOminoWords: MIN_MULTI_OMINO_WORDS, minShiftedCells: MIN_SHIFTED_CELLS, minRareLetters: MIN_RARE_LETTERS, maxRareLetters: MAX_RARE_LETTERS }, (puzzle) => {
      try {
        const savedDaily = debugDailySeed === null ? readDailyProgress(localStorage, dailySeed) : null
        const restored = savedDaily
          ? restoreLockedPlacements(puzzle, savedDaily.lockedPlacements)
          : { ominoes: puzzle.ominoes, lockedSequence: [] }
        if (savedDaily?.solved && Object.keys(savedDaily.lockedPlacements).length > 0 &&
          !isWinningBoard(puzzle.board, restored.ominoes, DICTIONARY)) {
          throw new Error('Stored Daily placements do not match the solved result')
        }
        dailyUndosRef.current = savedDaily?.unlocks ?? 0
        setDailyUndos(dailyUndosRef.current)
        setDailySolved(savedDaily?.solved ?? false)
        const history = savedDaily?.history ?? []
        dailyHistoryRef.current = history
        setDailyHistory(history)
        setDailyHistoryAvailable(savedDaily === null || savedDaily.history !== undefined)
        setDailyBoard({ puzzle, ...restored })
      } catch (error) {
        setDailyError(`Could not restore Daily progress: ${error instanceof Error ? error.message : String(error)}`)
      }
      setDailyLoading(false)
      setInitialDailySettled(true)
    }, (error) => {
      setDailyError(error)
      setDailyLoading(false)
      setInitialDailySettled(true)
    })
  }, [dailySeed, date, debugDailySeed, requestPuzzle, setDailyBoard])

  useEffect(() => {
    if (!titleReady) return
    const timer = setTimeout(() => setTitlePauseFinished(true), 1000)
    return () => clearTimeout(timer)
  }, [titleReady])

  useEffect(() => {
    if (!arcadeEntry || !arcadeTitleReady) return
    const timer = setTimeout(() => setArcadeTitlePauseFinished(true), 1000)
    return () => clearTimeout(timer)
  }, [arcadeEntry, arcadeTitleReady])

  useEffect(() => {
    const timer = setTimeout(() => {
      dailyUndosRef.current = 0
      setDailyUndos(0)
      setDailySolved(false)
      dailyHistoryRef.current = []
      setDailyHistory([])
      setDailyHistoryAvailable(true)
      setDailyBoard(null)
      requestDaily()
    }, 0)
    return () => {
      clearTimeout(timer)
      cancelRequest('daily')
    }
  }, [cancelRequest, dailySeed, requestDaily])

  useEffect(() => {
    const now = new Date()
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
    const refresh = () => setDate(utcDate())
    const timer = setTimeout(refresh, midnight - now.getTime() + 50)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [date])

  useEffect(() => {
    return () => {
      cancelRequest('arcade')
      if (beatTimer.current !== null) clearTimeout(beatTimer.current)
    }
  }, [cancelRequest])

  const pauseTimer = useCallback((reason: 'modal' | 'generating') => {
    pauseReasonsRef.current.add(reason)
    if (pausedAtRef.current === null &&
      (rushStatusRef.current === 'playing' || rushStatusRef.current === 'final-board')) {
      const now = Date.now()
      pausedAtRef.current = now
      if (rushStatusRef.current === 'playing') {
        setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - now) / 1000)))
      }
    }
  }, [])

  const unpauseTimer = useCallback((reason: 'modal' | 'generating') => {
    pauseReasonsRef.current.delete(reason)
    if (pauseReasonsRef.current.size > 0 || pausedAtRef.current === null) return
    if (rushStatusRef.current === 'playing') {
      deadlineRef.current += Date.now() - pausedAtRef.current
    }
    pausedAtRef.current = null
  }, [])

  const finishRush = useCallback(() => {
    if (rushStatusRef.current !== 'playing' && rushStatusRef.current !== 'final-board') return
    playSound('arcadeGameOver')
    rushStatusRef.current = 'finished'
    setRushStatus('finished')
    setShowRushResult(true)
    setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - (pausedAtRef.current ?? Date.now())) / 1000)))
    pausedAtRef.current = null
    pauseReasonsRef.current.clear()
    setEndRunConfirm(null)
    cancelRequest('arcade')
    nextRushPuzzle.current = null
    setRushLoading(false)
    setRushError(null)
    awaitingNext.current = false
    clearedPending.current = false
    beatFinished.current = false
    setWaitingForNext(false)
    setRushCompleting(false)
    if (beatTimer.current !== null) clearTimeout(beatTimer.current)
    const config = activeModeRef.current
    const isNewBest = Boolean(config && rushScoreRef.current > (arcadeBestsRef.current[config.id] ?? 0))
    setRushNewBest(isNewBest)
    setShowNewBestCelebration(isNewBest)
    if (config && isNewBest) {
      try {
        localStorage.setItem(arcadeBestKey(config.id), JSON.stringify(rushScoreRef.current))
        const bests = { ...arcadeBestsRef.current, [config.id]: rushScoreRef.current }
        arcadeBestsRef.current = bests
        setArcadeBests(bests)
      } catch (error) {
        setStorageError(`Could not save ${config.title} best: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }, [cancelRequest])

  const timeUp = useCallback(() => {
    if (rushStatusRef.current !== 'playing') return
    setTimeLeft(0)
    if (activeModeRef.current?.onTimeUp === 'hard-stop') {
      finishRush()
      return
    }
    rushStatusRef.current = 'final-board'
    playSound('timerFinalBoard')
    setRushStatus('final-board')
    cancelRequest('arcade')
    nextRushPuzzle.current = null
    unpauseTimer('generating')
    setRushLoading(false)
    setRushError(null)
    setWaitingForNext(false)
    if (clearedPending.current) {
      if (beatFinished.current && !pauseReasonsRef.current.has('modal')) finishRush()
    } else {
      awaitingNext.current = false
    }
  }, [cancelRequest, finishRush, unpauseTimer])

  useEffect(() => {
    if (rushStatus !== 'playing' || isConfirmingEndRun || showHelp || waitingForNext) return
    const interval = setInterval(() => {
      if (pausedAtRef.current !== null) return
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000))
      if (remaining > 0 && remaining <= 5 && remaining !== lastTimerTick.current) {
        playSound('timerTick')
        playHaptic('timerTick')
      }
      lastTimerTick.current = remaining
      setTimeLeft(remaining)
      if (remaining === 0) timeUp()
    }, 250)
    return () => clearInterval(interval)
  }, [isConfirmingEndRun, rushStatus, showHelp, timeUp, waitingForNext])

  const advanceRush = useCallback(() => {
    if (modeRef.current !== 'arcade' || rushStatusRef.current !== 'playing' ||
      pauseReasonsRef.current.has('modal') || !awaitingNext.current || !beatFinished.current ||
      !nextRushPuzzle.current) return
    unpauseTimer('generating')
    if (Date.now() >= deadlineRef.current) {
      timeUp()
      return
    }
    const puzzle = nextRushPuzzle.current
    nextRushPuzzle.current = null
    awaitingNext.current = false
    clearedPending.current = false
    beatFinished.current = false
    setWaitingForNext(false)
    setRushCompleting(false)
    scoredWordsRef.current = new Set()
    setRushBoard(newBoard(puzzle))
  }, [timeUp, unpauseTimer])

  const beginRush = useCallback((puzzle: Puzzle) => {
    const config = activeModeRef.current
    if (!config) return
    autoStartRush.current = false
    playSound('arcadeStart')
    lastTimerTick.current = null
    pausedAtRef.current = null
    pauseReasonsRef.current.clear()
    rushStatusRef.current = 'playing'
    deadlineRef.current = Date.now() + config.initialSeconds * 1000
    rushScoreRef.current = 0
    rushBoardsSolvedRef.current = 0
    scoredWordsRef.current = new Set()
    setRushBoard(newBoard(puzzle))
    setRushScore(0)
    setRushBoardsSolved(0)
    setRushNewBest(false)
    setShowNewBestCelebration(false)
    setTimeBonus(null)
    setTimeLeft(config.initialSeconds)
    setRushStatus('playing')
  }, [])

  const prepareRushPuzzle = useCallback((first: boolean, boardNumber: number) => {
    const config = activeModeRef.current
    if (!config || (!first && rushStatusRef.current !== 'playing')) return
    const currentOminoCount = getArcadeOminoCount(config, boardNumber)
    const minOverlappingCells = currentOminoCount >= 2 ? config.minOverlappingCells : 0
    const minTripleOverlappingCells = currentOminoCount >= 3 ? config.minTripleOverlappingCells : 0
    const maxValidWords = currentOminoCount === 1
      ? Math.max(config.maxInitialValidWords, 2)
      : config.maxInitialValidWords
    lastRushBoardNumberRef.current = boardNumber
    pendingRushOminoCountRef.current = currentOminoCount
    setRushLoading(true)
    setRushError(null)
    requestPuzzle('arcade', {
      date: utcDate(),
      seed: `random-${Date.now()}-${Math.random()}`,
      ominoCount: currentOminoCount,
      minZipf: config.minZipf,
      minOverlappingCells,
      minTripleOverlappingCells,
      maxValidWords,
    }, (puzzle) => {
      pendingRushOminoCountRef.current = null
      setRushLoading(false)
      if (first) {
        setArcadeFirstSettled(true)
        if (autoStartRush.current && modeRef.current === 'arcade') {
          beginRush(puzzle)
        } else {
          scoredWordsRef.current = new Set()
          setRushBoard(newBoard(puzzle))
        }
      } else {
        nextRushPuzzle.current = puzzle
        advanceRush()
      }
    }, (error) => {
      pendingRushOminoCountRef.current = null
      setRushLoading(false)
      if (first) setArcadeFirstSettled(true)
      setRushError(error)
    })
  }, [advanceRush, beginRush, requestPuzzle])

  const rushPuzzle = rushBoard?.puzzle
  useEffect(() => {
    if (mode !== 'arcade' || rushStatus !== 'playing' || !rushPuzzle) return
    const timer = setTimeout(() => prepareRushPuzzle(false, rushBoardsSolvedRef.current + 2), 0)
    return () => clearTimeout(timer)
  }, [mode, prepareRushPuzzle, rushPuzzle, rushStatus])

  function startRush() {
    if (!rushBoard || rushStatusRef.current !== 'idle') return
    beginRush(rushBoard.puzzle)
  }

  function scoreRush(words: string[]) {
    if (pausedAtRef.current !== null || awaitingNext.current) return
    if (rushStatusRef.current === 'playing' && Date.now() >= deadlineRef.current) {
      timeUp()
    }
    if (rushStatusRef.current !== 'playing' && rushStatusRef.current !== 'final-board') return
    const result = scoreRushLock(words, DICTIONARY, scoredWordsRef.current)
    if (result.newWords.length > 0) playSound('wordScore')
    if (result.boardCleared) playSound('boardClear')
    result.newWords.forEach((word) => scoredWordsRef.current.add(word))
    if (result.points > 0) {
      rushScoreRef.current += result.points
      setRushScore(rushScoreRef.current)
    }
    const seconds = scoreArcadeTimeBonus(result, activeModeRef.current?.timeBonus ?? null, rushStatusRef.current)
    if (seconds > 0) {
      deadlineRef.current += seconds * 1000
      setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000)))
      setTimeBonus({ id: ++bonusId.current, seconds })
    }
    if (!result.boardCleared) return result
    rushBoardsSolvedRef.current += 1
    setRushBoardsSolved(rushBoardsSolvedRef.current)
    setRushCompleting(true)
    awaitingNext.current = true
    clearedPending.current = true
    beatFinished.current = false
    beatTimer.current = setTimeout(() => {
      beatFinished.current = true
      if (pauseReasonsRef.current.has('modal')) return
      if (rushStatusRef.current === 'final-board') {
        finishRush()
        return
      }
      if (pausedAtRef.current === null && Date.now() >= deadlineRef.current) {
        timeUp()
        return
      }
      if (!nextRushPuzzle.current) {
        setWaitingForNext(true)
        pauseTimer('generating')
        return
      }
      advanceRush()
    }, 400)
    return result
  }

  function skipRush() {
    if (rushStatusRef.current !== 'playing' || awaitingNext.current) return
    if (pausedAtRef.current === null && Date.now() >= deadlineRef.current) {
      timeUp()
      return
    }
    const config = activeModeRef.current
    if (!config) return
    playSound('boardReset')
    awaitingNext.current = true
    beatFinished.current = true
    const boardNumber = rushBoardsSolvedRef.current + 1
    const desiredOminoCount = getArcadeOminoCount(config, boardNumber)
    if (nextRushPuzzle.current && nextRushPuzzle.current.ominoes.length === desiredOminoCount) {
      advanceRush()
      return
    }
    setWaitingForNext(true)
    pauseTimer('generating')
    if (nextRushPuzzle.current || pendingRushOminoCountRef.current !== desiredOminoCount) {
      cancelRequest('arcade')
      nextRushPuzzle.current = null
      prepareRushPuzzle(false, boardNumber)
    }
  }

  function openArcadeMode(firstSettled: boolean) {
    setArcadeTitleReady(false)
    setArcadeTitlePauseFinished(false)
    setArcadeFirstSettled(firstSettled)
    setArcadeEntry(true)
  }

  function clearArcadeMode() {
    cancelRequest('arcade')
    if (beatTimer.current !== null) clearTimeout(beatTimer.current)
    activeModeRef.current = undefined
    setSelectedArcadeModeId(null)
    setArcadeEntry(false)
    rushStatusRef.current = 'idle'
    autoStartRush.current = false
    awaitingNext.current = false
    clearedPending.current = false
    beatFinished.current = false
    nextRushPuzzle.current = null
    pausedAtRef.current = null
    pauseReasonsRef.current.clear()
    setRushStatus('idle')
    setRushLoading(false)
    setRushError(null)
    setShowRushResult(false)
    setRushNewBest(false)
    setShowNewBestCelebration(false)
    setWaitingForNext(false)
    setRushCompleting(false)
    setRushBoard(null)
    setRushScore(0)
    rushScoreRef.current = 0
    rushBoardsSolvedRef.current = 0
    setRushBoardsSolved(0)
    setTimeBonus(null)
    setTimeLeft(0)
  }

  function changeMode(next: Mode) {
    if (next === 'arcade' && !ENABLE_ARCADE) return
    if (modeRef.current === next) return
    playSound('uiClick')
    if (modeRef.current === 'arcade') {
      if (rushStatusRef.current === 'playing' || rushStatusRef.current === 'final-board') finishRush()
      clearArcadeMode()
    } else if (next === 'arcade') {
      clearArcadeMode()
    }
    modeRef.current = next
    setMode(next)
  }

  function performSelectDaily(debug: boolean) {
    changeMode('daily')
    if (!debug && debugDailySeed === null) return
    cancelRequest('daily')
    setDailyBoard(null)
    setDailyError(null)
    setDailyLoading(true)
    setDebugDailySeed(debug ? `debug-${Date.now()}-${Math.random()}` : null)
  }

  function selectDaily(debug: boolean) {
    if (modeRef.current === 'arcade') {
      if (rushStatusRef.current === 'playing' && pausedAtRef.current === null && Date.now() >= deadlineRef.current) {
        timeUp()
      }
      if (rushStatusRef.current === 'playing' || rushStatusRef.current === 'final-board') {
        pauseTimer('modal')
        playSound('uiClick')
        setEndRunConfirm({ kind: 'switch-daily', debug })
        return
      }
    }
    performSelectDaily(debug)
  }

  function playAgain() {
    playSound('uiClick')
    setShowRushResult(false)
    setRushNewBest(false)
    setShowNewBestCelebration(false)
    rushStatusRef.current = 'idle'
    setRushStatus('idle')
    setRushScore(0)
    rushScoreRef.current = 0
    rushBoardsSolvedRef.current = 0
    setRushBoardsSolved(0)
    setTimeLeft(activeModeRef.current?.initialSeconds ?? 0)
    autoStartRush.current = true
    prepareRushPuzzle(true, 1)
  }

  function selectArcadeMode(id: string | null) {
    playSound('uiClick')
    clearArcadeMode()
    const config = ARCADE_MODES.find((entry) => entry.id === id)
    if (!config) return
    activeModeRef.current = config
    setSelectedArcadeModeId(id)
    setTimeLeft(config.initialSeconds)
    openArcadeMode(false)
    prepareRushPuzzle(true, 1)
  }

  const confirmEndRush = useCallback(() => {
    if (rushStatusRef.current !== 'playing' && rushStatusRef.current !== 'final-board') return
    if (rushStatusRef.current === 'playing' && pausedAtRef.current === null && Date.now() >= deadlineRef.current) {
      timeUp()
      finishRush()
      return
    }
    if (rushStatusRef.current === 'final-board') {
      finishRush()
      return
    }
    pauseTimer('modal')
    playSound('uiClick')
    setEndRunConfirm({ kind: 'end-run' })
  }, [finishRush, pauseTimer, timeUp])

  function resumeRush() {
    setEndRunConfirm(null)
    if (!pauseReasonsRef.current.has('modal')) return
    unpauseTimer('modal')
    if (clearedPending.current && beatFinished.current && rushStatusRef.current === 'final-board') {
      finishRush()
    } else {
      advanceRush()
    }
  }

  function openHelp() {
    playSound('uiClick')
    if (modeRef.current === 'arcade' && rushStatusRef.current === 'playing' && pausedAtRef.current === null && Date.now() >= deadlineRef.current) {
      timeUp()
    }
    if (modeRef.current === 'arcade' &&
      (rushStatusRef.current === 'playing' || rushStatusRef.current === 'final-board')) {
      pauseTimer('modal')
    }
    setShowHelp(true)
  }

  function closeHelp() {
    playSound('uiClick')
    try {
      localStorage.setItem(SEEN_HELP_KEY, '1')
    } catch (error) {
      setStorageError(`Could not save help preference: ${error instanceof Error ? error.message : String(error)}`)
    }
    setShowHelp(false)
    if (pauseReasonsRef.current.has('modal') && !isConfirmingEndRun) resumeRush()
  }

  function saveDailyProgress(state: DailySavedState) {
    if (debugDailySeed !== null) return
    try {
      localStorage.setItem(dailySeed, JSON.stringify(state))
    } catch (error) {
      setStorageError(`Could not save Daily progress: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function recordDailyLock(colorClass: string, solved: boolean, board: BoardState) {
    const history = [...dailyHistoryRef.current, getOminoEmoji(colorClass)]
    dailyHistoryRef.current = history
    setDailyHistory(history)
    setDailySolved(solved)
    setDailyHistoryAvailable(true)
    saveDailyProgress({ solved, unlocks: dailyUndosRef.current, history, lockedPlacements: getLockedPlacements(board.ominoes, board.lockedSequence) })
  }

  function handleMute() {
    try {
      const next = toggleMute()
      setSoundMuted(next)
      if (!next) playSound('uiClick')
    } catch (error) {
      setStorageError(`Could not save sound preference: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function recordDailyUnlock(board: BoardState) {
    const history = [...dailyHistoryRef.current, UNLOCK_EMOJI]
    dailyHistoryRef.current = history
    setDailyHistory(history)
    dailyUndosRef.current += 1
    setDailyUndos(dailyUndosRef.current)
    saveDailyProgress({ solved: false, unlocks: dailyUndosRef.current, history, lockedPlacements: getLockedPlacements(board.ominoes, board.lockedSequence) })
  }

  const mainRef = useRef<HTMLElement>(null)
  const activeBoard = mode === 'daily' ? dailyBoard : activeMode ? rushBoard : null
  const arcadeBgClass = mode === 'arcade' && activeMode ? activeMode.bgColorClass.trim() : ''
  const arcadeFallbackBg = mode === 'arcade' && activeMode && !arcadeBgClass
    ? getPaleColor(activeMode.buttonColorClass)
    : undefined
  const rushBest = activeMode ? arcadeBests[activeMode.id] ?? 0 : 0
  const showPage = titlePauseFinished && initialDailySettled
  const arcadeOpening = mode === 'arcade' && arcadeEntry &&
    (!arcadeTitlePauseFinished || !arcadeFirstSettled)

  useLayoutEffect(() => {
    const main = mainRef.current
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!main || mode !== 'arcade' || !activeMode) {
      main?.style.removeProperty('--arcade-bg')
      document.documentElement.style.backgroundColor = ''
      if (themeColor) themeColor.content = '#f8fafc'
      return
    }
    const resolvedBg = getComputedStyle(main).backgroundColor
    main.style.setProperty('--arcade-bg', resolvedBg)
    document.documentElement.style.backgroundColor = resolvedBg
    if (themeColor) themeColor.content = resolvedBg
    return () => {
      main.style.removeProperty('--arcade-bg')
      document.documentElement.style.backgroundColor = ''
      if (themeColor) themeColor.content = '#f8fafc'
    }
  }, [activeMode, arcadeBgClass, arcadeFallbackBg, mode])

  return (
    <main
      ref={mainRef}
      aria-busy={!showPage || arcadeOpening}
      className={`game-shell ${mode === 'daily' ? `daily-game-shell ${dailySolved ? 'daily-solved-shell' : ''}` : activeMode ? 'arcade-game-shell' : 'arcade-mode-shell'} mx-auto flex min-h-[100dvh] w-full flex-col items-center justify-center gap-[clamp(0.5rem,2dvh,1.25rem)] overflow-x-hidden px-3 py-2 text-slate-950 sm:py-3 ${arcadeBgClass || (arcadeFallbackBg ? '' : 'bg-white')}`}
      style={arcadeFallbackBg ? { backgroundColor: arcadeFallbackBg } : undefined}
    >
      <header className="game-header relative flex flex-col gap-1 text-center" style={arcadeOpening ? { display: 'none' } : undefined}>
        {showPage && <p className="text-[10px] font-semibold tracking-[0.25em] text-slate-500 uppercase">a word puzzle by Ric Haines</p>}
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl"><AnimatedTitle words={TITLE_WORDS} interactive={showPage} onInitialAnimationComplete={() => setTitleReady(true)} /></h1>
        {showPage && <div className="flex items-center justify-center gap-2">
          <button aria-label="How to play" className="flex size-7 items-center justify-center rounded-full border bg-white/20 border-slate-400 text-sm font-bold shadow-2xl cursor-pointer" onClick={openHelp} type="button">?</button>
          <button aria-label={soundMuted ? 'Unmute sound' : 'Mute sound'} aria-pressed={soundMuted} className="flex size-7 items-center justify-center rounded-full border bg-white/20 border-slate-400 shadow-2xl cursor-pointer" onClick={handleMute} type="button">
            <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M4 9v6h4l5 4V5L8 9H4Z" />
              {soundMuted ? <path d="m17 9 5 6m0-6-5 6" /> : <path d="M17 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12" />}
            </svg>
          </button>
        </div>}
      </header>
      {arcadeOpening && <header className="text-center">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl"><AnimatedTitle words={TITLE_WORDS} interactive={false} onInitialAnimationComplete={() => setArcadeTitleReady(true)} /></h1>
        <p className="sr-only" role="status">Preparing Arcade puzzle...</p>
      </header>}
      {showPage && !arcadeOpening && <>
      <div className="game-mode-row flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {ENABLE_ARCADE && <div aria-label="Game mode" className="flex rounded-lg bg-slate-800 p-1 shadow-sm" role="group">
          {(['daily', 'arcade'] as const).map((option) => (
            <button
              aria-pressed={mode === option}
              className={`cursor-pointer rounded-md px-2 py-1 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${mode === option ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'}`}
              key={option}
              onClick={(event) => {
                if (option === 'daily') {
                  selectDaily(event.shiftKey && event.ctrlKey &&
                    heldLeftModifiers.current.has('ShiftLeft') && heldLeftModifiers.current.has('ControlLeft'))
                } else {
                  changeMode(option)
                }
              }}
              type="button"
            >
              {option === 'daily' ? 'Daily' : 'Arcade'}
            </button>
          ))}
        </div>}
        {mode === 'daily' ? (
          <div className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
            <time dateTime={date}>{formatDailyDate(date, DICTIONARY_LOCALE)}</time>
            {debugDailySeed !== null && <span>Debug puzzle</span>}
          </div>
        ) : activeMode && (
          <div className="arcade-hud flex flex-wrap items-center justify-center gap-4 text-base font-semibold">
            <span>{activeMode.title}</span>
            <button className={`rounded-xl border bg-white/20 shadow-2xl border-slate-400 pr-3 pl-2 py-0.5 text-sm sm:text-base ${rushStatus !== 'idle' && rushStatus !== 'finished' ? 'invisible' : ''}`} onClick={() => selectArcadeMode(null)} tabIndex={rushStatus === 'idle' || rushStatus === 'finished' ? undefined : -1} type="button">← Modes</button>
            
          </div>
        )}
      </div>
      {mode === 'arcade' && activeMode && (
        <div className="arcade-score-panel flex w-full flex-col items-center justify-center text-center">
          {rushStatus === 'finished' ? (
            <div className="flex flex-wrap items-center justify-center gap-x-3 text-sm font-bold sm:text-base" role="status">
              <span><span className="sr-only">Run finished! </span>Final Score: {rushScore}</span>
              <span>Boards Cleared: {rushBoardsSolved}</span>
              <span>P.B. Score: {rushBest}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-x-4 text-xl font-extrabold tabular-nums sm:text-2xl">
              <span className="font-bold">Score: {rushScore}</span>
              <span className="font-semibold">Best: {rushBest}</span>
            </div>
          )}
          {rushStatus === 'finished' ? (
            <div className="arcade-score-actions flex h-10 items-center justify-center gap-2">
              <button className="rounded-md bg-slate-900 px-4 py-1 text-lg font-semibold text-white shadow-2xl" onClick={playAgain} type="button">PLAY AGAIN</button>
              <CopyResultButton text={formatArcadeShareText({ modeTitle: activeMode.title, score: rushScore, boardsCleared: rushBoardsSolved })} />
            </div>
          ) : (rushStatus === 'playing' || rushStatus === 'final-board') && waitingForNext && !rushError ? <p className="arcade-score-actions flex h-10 items-center justify-center" role="status">Preparing the next puzzle...</p> : null}
        </div>
      )}
      {storageError && <p className="text-center text-sm text-red-600" role="alert">{storageError}</p>}
      {mode === 'daily' ? (
        <>
          {dailySolved && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg bg-emerald-100 px-3 py-1 text-center text-xs sm:text-sm" role="status">
              <p className="font-bold">{debugDailySeed !== null ? 'Debug Puzzle Solved!' : 'Daily Solved!'} UNLOCKS: {dailyUndos}</p>
              {debugDailySeed === null && <CopyResultButton text={formatDailyShareText({ utcDate: date, unlocks: dailyUndos, history: dailyHistoryAvailable ? dailyHistory : null })} />}
              {ENABLE_ARCADE && <button className="rounded-md bg-emerald-700 px-3 py-1 font-semibold text-white" onClick={() => changeMode('arcade')} type="button">Play Arcade</button>}
            </div>
          )}
          {dailyLoading && !dailyBoard && <p role="status">Generating today's puzzle...</p>}
          {dailyError && <div className="text-center"><p className="text-red-600" role="alert">{dailyError}</p><button className="mt-2 rounded border px-4 py-2" onClick={() => debugDailySeed === null ? requestDaily() : selectDaily(true)} type="button">Retry</button></div>}
        </>
      ) : !activeMode ? (
        <section aria-labelledby="arcade-modes-title" className="arcade-mode-selection w-full max-w-2xl">
          <h2 className="mb-2 text-center text-lg font-bold sm:text-xl" id="arcade-modes-title">Choose an Arcade mode</h2>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
            {ARCADE_MODES.map((entry) => {
              const buttonBg = getButtonColor(entry.buttonColorClass)
              return (
              <button
                className={`flex flex-col font-medium gap-2 rounded-xl border border-slate-400 p-3 text-left hover:border-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:p-4 ${buttonBg ? '' : entry.buttonColorClass}`}
                key={entry.id}
                onClick={() => selectArcadeMode(entry.id)}
                style={{ textAlign: 'justify', ...(buttonBg ? { backgroundColor: buttonBg } : {}), boxShadow: '2px 12px 16px rgba(0, 0, 0, 0.4)' }}
                type="button"
              >
                <span className="text-lg font-bold sm:text-xl">{entry.title}</span>
                <span className="text-base text-slate-800">{entry.subtitle}</span>
                <span className="flex flex-wrap gap-2 text-sm font-semibold">
                  <span className="rounded-full bg-white/60 px-2 py-1">{entry.ominoIncreaseAtBoards?.length ? 'Increasing Ominoes' : `${entry.ominoCount} ${entry.ominoCount === 1 ? 'Omino' : 'Ominoes'}`}</span>
                  <span className="rounded-full bg-white/60 px-2 py-1">Personal Best: {arcadeBests[entry.id] ?? 0}</span>
                </span>
              </button>
              )
            })}
          </div>
        </section>
      ) : (
        <>
          {rushError && <div className="text-center"><p className="text-red-600" role="alert">{rushError}</p><button className="mt-2 rounded border px-4 py-2" onClick={() => prepareRushPuzzle(rushStatusRef.current === 'idle', rushStatusRef.current === 'idle' ? 1 : lastRushBoardNumberRef.current)} type="button">Retry</button></div>}
        </>
      )}
      {mode === 'arcade' && activeMode && !activeBoard && <ArcadeGamePlaceholder buttonColorClass={activeMode.buttonColorClass} />}
      {activeBoard && (
        <Game
          boardState={activeBoard}
          disabled={showHelp || (mode === 'daily' ? dailySolved : (rushStatus !== 'playing' && rushStatus !== 'final-board') || waitingForNext || rushCompleting || isConfirmingEndRun)}
          hideLetters={mode === 'arcade' && rushStatus === 'idle'}
          buttonColorClass={activeMode?.buttonColorClass ?? 'bg-blue-400'}
          mode={mode}
          obscureGrid={isConfirmingEndRun || (showHelp && mode === 'arcade' && (rushStatus === 'playing' || rushStatus === 'final-board'))}
          onAbort={confirmEndRush}
          onBoardChange={mode === 'daily' ? setDailyBoard : setRushBoard}
          onSkip={skipRush}
          onRushLock={scoreRush}
          onStartRush={startRush}
          onDailyLock={recordDailyLock}
          onTimeBonusEnd={() => setTimeBonus(null)}
          onUndo={(board) => { if (mode === 'daily') recordDailyUnlock(board) }}
          rushPlaying={rushStatus === 'playing' || rushStatus === 'final-board'}
          rushIdle={rushStatus === 'idle'}
          startDisabled={!rushBoard || rushLoading || !!rushError}
          startLabel={rushLoading ? 'Preparing puzzle...' : 'START'}
          finalBoard={rushStatus === 'final-board'}
          canSkip={rushStatus === 'playing'}
          dailyUndos={dailyUndos}
          timeBonus={timeBonus}
          timeLeft={timeLeft}
        />
      )}
      {showRushResult && activeMode && !showHelp && (
        <RushResultDialog
          boards={rushBoardsSolved}
          isNewBest={rushNewBest}
          modeTitle={activeMode.title}
          onCelebrationComplete={() => setShowNewBestCelebration(false)}
          onOkay={() => {
            playSound('uiClick')
            setShowRushResult(false)
            setShowNewBestCelebration(false)
          }}
          onPlayAgain={playAgain}
          score={rushScore}
          showCelebration={showNewBestCelebration}
        />
      )}
      {endRunConfirm && (
        <EndRunDialog
          cancelLabel={endRunConfirm.kind === 'switch-daily' ? 'Keep Playing' : 'Resume'}
          confirmLabel={endRunConfirm.kind === 'switch-daily' ? 'Switch to Daily' : 'End Run'}
          message={endRunConfirm.kind === 'switch-daily' ? 'Switching to Daily will end your current Arcade game. Are you sure?' : undefined}
          onEnd={() => {
            if (endRunConfirm.kind === 'switch-daily') {
              performSelectDaily(endRunConfirm.debug)
            } else {
              playSound('uiClick')
              finishRush()
            }
          }}
          onResume={() => { playSound('uiClick'); resumeRush() }}
          title={endRunConfirm.kind === 'switch-daily' ? 'Switch to Daily?' : 'End this run?'}
        />
      )}
      {showHelp && <HowToPlayModal onClose={closeHelp} />}
      </>}
    </main>
  )
}

function RushResultDialog({ score, boards, isNewBest, showCelebration, modeTitle, onCelebrationComplete, onPlayAgain, onOkay }: {
  score: number
  boards: number
  isNewBest: boolean
  showCelebration: boolean
  modeTitle: string
  onCelebrationComplete: () => void
  onPlayAgain: () => void
  onOkay: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      aria-describedby="rush-result-summary"
      aria-labelledby="rush-result-title"
      className="m-auto w-[min(90vw,24rem)] rounded-xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault()
        onOkay()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onOkay()
        }
      }}
      ref={dialogRef}
    >
      <h2 className="text-center text-xl font-bold" id="rush-result-title">Game Over!</h2>
      
      <div className="mt-4 space-y-1 text-center" id="rush-result-summary">
        
        
        <p>Final Score: <strong>{score}</strong></p>
        <p>Boards Cleared: <strong>{boards}</strong></p>

        {isNewBest && <p className="pt-2 text-lg font-extrabold text-amber-600">New Personal Best!</p>}
        
        
        <div className="flex flex-wrap items-center justify-center gap-3">
          {false && <CopyResultButton text={formatArcadeShareText({ modeTitle, score, boardsCleared: boards })} />}
        </div>
      
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">

        {false && <button className="rounded-lg bg-slate-900 px-4 py-2 text-lg font-semibold text-white" onClick={onPlayAgain} type="button">Play Again</button>}
        <button className="rounded-lg border border-slate-400 px-4 py-2 font-semibold" onClick={onOkay} type="button">Okay</button>
      </div>
      {showCelebration && (
        <PerfectCelebration
          label="New Personal Best!"
          onComplete={onCelebrationComplete}
        />
      )}
    </dialog>
  )
}

function EndRunDialog({ title, message, cancelLabel, confirmLabel, onResume, onEnd }: {
  title: string
  message?: string
  cancelLabel: string
  confirmLabel: string
  onResume: () => void
  onEnd: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      aria-describedby={message ? 'end-run-message' : undefined}
      aria-labelledby="end-run-title"
      className="m-auto w-[min(90vw,24rem)] rounded-xl bg-white p-6 text-slate-950 shadow-xl backdrop:bg-stone-950/80 backdrop:backdrop-blur-lg"
      onCancel={(event) => {
        event.preventDefault()
        onResume()
      }}
      ref={dialogRef}
    >
      <h2 className="text-center text-xl font-bold" id="end-run-title">{title}</h2>
      {message && <p className="mt-2 text-center text-sm text-slate-600" id="end-run-message">{message}</p>}
      <div className="mt-5 flex justify-center gap-3">
        <button autoFocus className="cursor-pointer rounded-lg border border-slate-400 px-4 py-2 font-semibold" onClick={onResume} type="button">{cancelLabel}</button>
        <button className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white" onClick={onEnd} type="button">{confirmLabel}</button>
      </div>
    </dialog>
  )
}

function WordIndicator({ status }: { status: WordStatus }) {
  return (
    <span
      className={`size-2.5 rounded-full transition-all duration-200 ${
        status === 'valid' ? 'scale-125 bg-emerald-500'
          : status === 'modified' ? 'scale-125 bg-amber-500'
            : status === 'invalid' ? 'scale-125 bg-red-500'
              : 'bg-gray-200'
      }`}
      data-status={status}
      data-valid={status === 'valid'}
    />
  )
}

function ArcadeGamePlaceholder({ buttonColorClass }: { buttonColorClass: string }) {
  const buttonBg = getButtonColor(buttonColorClass)
  return (
    <div aria-hidden="true" inert className="arcade-game-area invisible flex w-full max-w-4xl flex-col items-center gap-2 md:w-fit md:portrait:w-full md:gap-3">
      <div className="w-full landscape:w-3/4 [container-type:inline-size]">
        <AlphabetHelper activeLetter={null} />
      </div>
      <div className="arcade-game-body flex w-full flex-col items-center justify-center gap-2 md:flex-row md:items-start md:gap-8 md:landscape:items-stretch">
        <div className="flex w-fit shrink-0 flex-col pb-4">
          <div style={{ width: 'var(--game-grid-width)', height: 'var(--game-grid-width)' }} />
        </div>
        <div className="game-piece-panel flex w-full max-w-sm flex-col items-center gap-2 md:w-80 md:landscape:pb-4">
          <div className="game-control-row flex w-full items-center gap-2">
            <div className="game-piece-buttons flex min-w-0 flex-1 flex-wrap items-center justify-start gap-2">
              <button className={`game-piece-control rounded-lg border-3 border-black/50 px-2 py-1 text-sm font-extrabold sm:px-3 sm:text-base ${buttonBg ? '' : buttonColorClass}`} style={buttonBg ? { backgroundColor: buttonBg } : undefined} type="button">START</button>
            </div>
            <div className="game-counter relative shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-2xl font-extrabold tabular-nums" style={{ fontFamily: '"Google Sans Code", monospace' }}>00:00</div>
          </div>
          <div className="piece-tray arcade-piece-tray relative w-full rounded-xl border px-2 py-6 shadow-[inset_0_2px_6px_rgba(15,23,42,0.1)]" style={{ minHeight: ARCADE_TRAY_MIN_HEIGHT }} />
        </div>
      </div>
      <div className="flex justify-center gap-2">
        <button className="rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-semibold" type="button">Skip Board</button>
        <button className="rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-semibold" type="button">End Run</button>
      </div>
    </div>
  )
}

function Game({ boardState, buttonColorClass, canSkip, dailyUndos, disabled, finalBoard, hideLetters, mode, obscureGrid, onAbort, onBoardChange, onDailyLock, onRushLock, onSkip, onStartRush, onTimeBonusEnd, onUndo, rushIdle, rushPlaying, startDisabled, startLabel, timeBonus, timeLeft }: {
  boardState: BoardState
  buttonColorClass: string
  canSkip: boolean
  dailyUndos: number
  disabled: boolean
  finalBoard: boolean
  hideLetters: boolean
  mode: Mode
  obscureGrid: boolean
  onAbort: () => void
  onBoardChange: (board: BoardState) => void
  onDailyLock: (colorClass: string, solved: boolean, board: BoardState) => void
  onRushLock: (words: string[]) => ReturnType<typeof scoreRushLock> | undefined
  onSkip: () => void
  onStartRush: () => void
  onTimeBonusEnd: () => void
  onUndo: (board: BoardState) => void
  rushIdle: boolean
  rushPlaying: boolean
  startDisabled: boolean
  startLabel: string
  timeBonus: { id: number; seconds: number } | null
  timeLeft: number
}) {
  const { puzzle, ominoes, lockedSequence } = boardState
  const board: GridCell[] = puzzle.board
  const [previousPuzzle, setPreviousPuzzle] = useState(puzzle)
  const [previousMode, setPreviousMode] = useState(mode)
  const [previousDisabled, setPreviousDisabled] = useState(disabled)
  const [previousHideLetters, setPreviousHideLetters] = useState(hideLetters)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [hoveredCell, setHoveredCell] = useState<Position | null>(null)
  const [hoveredLetterIndex, setHoveredLetterIndex] = useState<number | null>(null)
  const [dragGeometry, setDragGeometry] = useState<DragGeometry | null>(null)
  const [scorePops, setScorePops] = useState<{ id: number; x: number; y: number; bonus: boolean; drift: 'left' | 'right' | 'none' }[]>([])
  const [perfectCelebration, setPerfectCelebration] = useState<{ id: number; origin: { x: number; y: number } } | null>(null)
  const scorePopId = useRef(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const trayRef = useRef<HTMLDivElement>(null)
  const lastSnapCell = useRef<Position | null>(null)
  const previousTrayPositions = useRef(new Map<string, { left: number; top: number }>())
  if (previousPuzzle !== puzzle || previousMode !== mode || previousDisabled !== disabled || previousHideLetters !== hideLetters) {
    if (previousMode !== mode || hideLetters) setScorePops([])
    if (previousPuzzle !== puzzle || previousMode !== mode) setPerfectCelebration(null)
    setPreviousPuzzle(puzzle)
    setPreviousMode(mode)
    setPreviousDisabled(disabled)
    setPreviousHideLetters(hideLetters)
    setActiveId(null)
    setHoveredCell(null)
    setHoveredLetterIndex(null)
    setDragGeometry(null)
  }
  const sensors = useSensors(useSensor(PointerSensor))
  const activeOmino = ominoes.find((omino) => omino.id === activeId)
  const unlockedOnBoard = ominoes.filter(
    (omino) => omino.boardPosition !== undefined && !omino.isLocked,
  )
  const floatingOmino = unlockedOnBoard[0]
  const trayOminoes = ominoes.filter((omino) => omino.boardPosition === undefined)
  const trayOminoIds = trayOminoes.map((omino) => omino.id).join(',')
  const trayColumns = puzzle.ominoes.reduce(
    (total, omino) => total + Math.max(...omino.cells.map((cell) => cell.x)) + 1,
    0,
  )
  const startButtonBg = getButtonColor(buttonColorClass)
  const trayStyle: CSSProperties & { '--tray-columns': number; '--tray-gap-count': number; '--tray-fixed-width': string; '--circle-factor': number; '--circle-ry-scale': number } = {
    '--tray-columns': trayColumns,
    '--circle-factor': puzzle.ominoes.length > 1 ? 1 / (2 * Math.sin(Math.PI / puzzle.ominoes.length)) : 0,
    '--circle-ry-scale': puzzle.ominoes.length > 4 ? 1.5 : 1.1,
    '--tray-gap-count': Math.max(1, puzzle.ominoes.length - 1),
    '--tray-fixed-width': `${(trayColumns - puzzle.ominoes.length) * 4 + (puzzle.ominoes.length - 1) * 12 + 2}px`,
    ...(mode === 'arcade' ? { minHeight: ARCADE_TRAY_MIN_HEIGHT } : {}),
  }
  // Removing a piece can rewrap the rest into taller rows.
  const trayLayouts = [
    puzzle.ominoes,
    ...puzzle.ominoes.map((_, index) => puzzle.ominoes.filter((_, i) => i !== index)),
  ]
  const previewAnchor = hoveredCell && dragGeometry
    ? getDropAnchor(hoveredCell, dragGeometry.grabbed)
    : undefined
  const boardPreview = activeId
    ? {
        ominoId: activeId,
        anchor: previewAnchor,
      }
    : undefined
  const boardShifts = getBoardShifts(board, ominoes, boardPreview)
  const boardColors = getBoardCoverage(board, ominoes, boardPreview).map((covering) =>
    covering.map((omino) => getOminoColor(omino.colorClass)),
  )
  const wordStatus = hideLetters
    ? Array<WordStatus>(6).fill('hidden')
    : getWordStatuses(board, ominoes, DICTIONARY, boardPreview, LIVE_WORD_INDICATORS)
  const rowStatus = { 0: wordStatus[0], 2: wordStatus[1], 4: wordStatus[2] }
  const colStatus = { 0: wordStatus[3], 2: wordStatus[4], 4: wordStatus[5] }
  const hoveredLetter = hoveredLetterIndex === null
    ? null
    : shiftLetter(hideLetters ? 'X' : board[hoveredLetterIndex].baseLetter, boardShifts[hoveredLetterIndex] ?? 0)
  const outlinedOmino = activeId !== null ? activeOmino : floatingOmino
  const outlineAnchor = activeId !== null ? previewAnchor : floatingOmino?.boardPosition
  const previewOutlines = getPreviewOutlines(board, outlinedOmino, outlineAnchor)
  const isWin = isWinningBoard(board, ominoes, DICTIONARY)
  const undoTargetId = !isWin && activeId === null && !floatingOmino
    ? lockedSequence[lockedSequence.length - 1]
    : undefined
  const undoTarget = ominoes.find((omino) => omino.id === undoTargetId)

  useLayoutEffect(() => {
    const items = trayRef.current?.querySelectorAll<HTMLElement>('[data-tray-omino-id]')
    if (!items) return

    const nextPositions = new Map<string, { left: number; top: number }>()
    for (const item of items) {
      const id = item.dataset.trayOminoId
      if (!id) continue

      const { left, top } = item.getBoundingClientRect()
      const previous = previousTrayPositions.current.get(id)
      if (previous) {
        const x = previous.left - left
        const y = previous.top - top
        if (x !== 0 || y !== 0) {
          item.style.transition = 'none'
          item.style.transform = `translate(${x}px, ${y}px)`
          item.getBoundingClientRect()
          requestAnimationFrame(() => {
            item.style.transition = 'transform 300ms ease-in-out'
            item.style.transform = 'translate(0, 0)'
          })
        }
      }
      nextPositions.set(id, { left, top })
    }
    previousTrayPositions.current = nextPositions
  }, [trayOminoIds])

  const highlightAt = useCallback((clientX: number, clientY: number) => {
    const cells = boardRef.current?.querySelectorAll('[role="gridcell"]')
    if (!cells) return
    const index = Array.from(cells)
      .findIndex((cell) => {
        const rect = cell.getBoundingClientRect()
        return clientX >= rect.left && clientX < rect.right &&
          clientY >= rect.top && clientY < rect.bottom
      })
    setHoveredLetterIndex(index >= 0 && !board[index].isBlackSquare ? index : null)
  }, [board])

  useEffect(() => {
    let touchId: number | null = null
    function onPointerDown(event: PointerEvent) {
      if (event.pointerType !== 'touch' || touchId !== null || !(event.target instanceof Node)) return
      if (!boardRef.current?.contains(event.target) && !trayRef.current?.contains(event.target)) return
      touchId = event.pointerId
      highlightAt(event.clientX, event.clientY)
    }
    function onPointerMove(event: PointerEvent) {
      if (event.pointerId === touchId) highlightAt(event.clientX, event.clientY)
    }
    function onPointerEnd(event: PointerEvent) {
      if (event.pointerId !== touchId) return
      touchId = null
      setHoveredLetterIndex(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('pointermove', onPointerMove, true)
    document.addEventListener('pointerup', onPointerEnd, true)
    document.addEventListener('pointercancel', onPointerEnd, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('pointermove', onPointerMove, true)
      document.removeEventListener('pointerup', onPointerEnd, true)
      document.removeEventListener('pointercancel', onPointerEnd, true)
    }
  }, [highlightAt])

  function handleDragStart(event: DragStartEvent) {
    if (disabled || isWin) return
    lastSnapCell.current = null
    const omino = ominoes.find((piece) => piece.id === event.active.id)
    if (!omino) {
      console.error('Unable to find the dragged omino:', event.active.id)
      return
    }
    if (omino.isLocked) return

    const pointer = event.activatorEvent
    const cell = pointer.target instanceof Element
      ? pointer.target.closest<HTMLElement>('[data-omino-cell]')
      : null
    const source = cell?.closest('button')
    const board = boardRef.current
    const boardCell = board?.querySelector<HTMLElement>('[role="gridcell"]')
    const x = Number(cell?.dataset.cellX)
    const y = Number(cell?.dataset.cellY)
    if (
      !(pointer instanceof PointerEvent) ||
      !cell || !source || !board || !boardCell ||
      !Number.isInteger(x) || !Number.isInteger(y)
    ) {
      console.error('Unable to determine drag geometry for omino:', omino.id)
      return
    }

    const boardStyle = getComputedStyle(board)
    const gap = {
      x: parseFloat(boardStyle.columnGap),
      y: parseFloat(boardStyle.rowGap),
    }
    if (!Number.isFinite(gap.x) || !Number.isFinite(gap.y)) {
      console.error('Unable to determine board spacing for omino:', omino.id)
      return
    }
    setDragGeometry(getDragGeometry(
      omino,
      { x, y },
      { x: pointer.clientX, y: pointer.clientY },
      source.getBoundingClientRect(),
      cell.getBoundingClientRect(),
      boardCell.getBoundingClientRect(),
      gap,
    ))
    playSound('ominoPickup')
    playHaptic('ominoPickup')

    if (omino.boardPosition === undefined) {
      const returned = ominoes.filter((piece) =>
        piece.id !== omino.id && !piece.isLocked && piece.boardPosition,
      )
      if (returned.length > 0) {
        onBoardChange({ ...boardState, ominoes: ominoes.map((piece) =>
          piece.id !== omino.id && !piece.isLocked && piece.boardPosition
            ? { ...piece, boardPosition: undefined }
            : piece,
        ) })
      }
    }
    setActiveId(omino.id)
  }

  function handleDragOver(event: DragOverEvent) {
    if (disabled || activeId === null) return
    if (!event.over) {
      lastSnapCell.current = null
      setHoveredCell(null)
      return
    }
    const { x, y } = event.over.data.current ?? {}
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      console.error('The drag target is missing valid board coordinates:', event.over.id)
      lastSnapCell.current = null
      setHoveredCell(null)
      return
    }
    if (lastSnapCell.current?.x !== x || lastSnapCell.current?.y !== y) {
      lastSnapCell.current = { x, y }
      playSound('ominoSnap')
      playHaptic('ominoSnap')
    }
    setHoveredCell({ x, y })
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null)
    setHoveredCell(null)
    setDragGeometry(null)
    if (disabled || isWin || activeId === null) return
    const omino = ominoes.find((piece) => piece.id === event.active.id)
    if (!omino) {
      console.error('Unable to find the dragged omino:', event.active.id)
      return
    }
    if (omino.isLocked) return
    if (!dragGeometry) {
      console.error('Unable to place omino without drag geometry:', omino.id)
      return
    }

    let anchor: Position | undefined
    if (event.over) {
      const { x, y } = event.over.data.current ?? {}
      if (!Number.isInteger(x) || !Number.isInteger(y)) {
        console.error('The drop target is missing valid board coordinates:', event.over.id)
      } else {
        anchor = getDropAnchor({ x, y }, dragGeometry.grabbed)
      }
    }

    const boardPosition = anchor && fitsBoard(omino, anchor) ? anchor : undefined
    playSound(boardPosition ? 'ominoDrop' : 'ominoReturn')
    playHaptic('ominoDrop')
    onBoardChange({
      ...boardState,
      ominoes: ominoes.map((piece) =>
        piece.id === omino.id ? { ...piece, boardPosition } : piece,
      ),
    })
  }

  function handleLock(ominoId: string) {
    if (disabled || isWin) return
    const omino = ominoes.find((piece) => piece.id === ominoId)
    if (!omino || omino.isLocked || !omino.boardPosition || activeId !== null) return

    const nextOminoes = ominoes.map((piece) =>
        piece.id === ominoId ? { ...piece, isLocked: true } : piece,
    )
    const nextBoard = { ...boardState, ominoes: nextOminoes, lockedSequence: [...lockedSequence, ominoId] }
    playSound('ominoLock')
    onBoardChange(nextBoard)
    if (mode === 'arcade') {
      const result = onRushLock(extractWords(getCurrentBoardView(board, nextOminoes)))
      if (result) {
        const pops = result.newWordIndices.map((index) => ({
          id: ++scorePopId.current,
          x: index < 3 ? 2 : (index - 3) * 2,
          y: index < 3 ? index * 2 : 2,
          bonus: false,
          drift: index === 1 ? 'left' as const : index === 4 ? 'right' as const : 'none' as const,
        }))
        if (result.boardCleared) {
          pops.push({ id: ++scorePopId.current, x: 2, y: 2, bonus: true, drift: 'none' })
        }
        setScorePops((current) => [...current, ...pops])
      }
    } else {
      const solved = isWinningBoard(board, nextOminoes, DICTIONARY)
      if (solved) {
        playSound('dailyWin')
        if (dailyUndos === 0) {
          const rect = boardRef.current?.getBoundingClientRect()
          setPerfectCelebration({
            id: ++scorePopId.current,
            origin: rect
              ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
              : { x: window.innerWidth / 2, y: window.innerHeight / 2 },
          })
        }
      }
      onDailyLock(omino.colorClass, solved, nextBoard)
    }
  }

  function handleUndo() {
    if (disabled || activeId !== null || isWin || floatingOmino) return
    const result = undoLastLock(ominoes, lockedSequence)
    if (!result) return

    const nextBoard = { ...boardState, ...result }
    playSound('ominoUnlock')
    onBoardChange(nextBoard)
    onUndo(nextBoard)
  }

  function handleRecall() {
    if (disabled || activeId !== null || isWin || !floatingOmino) return
    playSound('ominoReturn')
    onBoardChange({ ...boardState, ominoes: recallOmino(ominoes, floatingOmino.id) })
  }

  const positionOverlay: Modifier = ({ transform }) => ({
    ...transform,
    x: transform.x + (dragGeometry?.offset.x ?? 0),
    y: transform.y + (dragGeometry?.offset.y ?? 0),
  })

  return (
    <DndContext
      accessibility={{
        screenReaderInstructions: {
          draggable: 'Use a pointer to drag this piece onto the board.',
        },
        announcements: {
          ...defaultAnnouncements,
          onDragEnd({ active, over }) {
            const omino = ominoes.find((piece) => piece.id === active.id)
            const { x, y } = over?.data.current ?? {}
            const anchor = dragGeometry && Number.isInteger(x) && Number.isInteger(y)
              ? getDropAnchor({ x, y }, dragGeometry.grabbed)
              : undefined
            if (
              !omino ||
              !anchor ||
              !fitsBoard(omino, anchor)
            ) {
              return `${active.id} returned to the tray.`
            }
            return `${active.id} placed at row ${anchor.y + 1}, column ${anchor.x + 1}.`
          },
        },
      }}
      collisionDetection={pointerWithin}
      onDragCancel={() => {
        setActiveId(null)
        setHoveredCell(null)
        setDragGeometry(null)
      }}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
      onDragStart={handleDragStart}
      sensors={sensors}
    >
      <div className={`${mode === 'arcade' ? 'arcade-game-area' : 'daily-game-area'} flex w-full max-w-4xl flex-col items-center gap-2 md:w-fit md:portrait:w-full md:gap-3`}>
        <div className="w-full landscape:w-3/4 [container-type:inline-size]">
          <AlphabetHelper activeLetter={hoveredLetter} />
        </div>
        <div className={`${mode === 'arcade' ? 'arcade-game-body' : 'daily-game-body'} flex w-full flex-col items-center justify-center gap-2 md:flex-row md:items-start md:gap-8 md:landscape:items-stretch`}>
          <section aria-label="Game board" className={`flex w-fit shrink-0 flex-col pb-4 md:landscape:justify-center ${obscureGrid ? 'blur-xl' : ''}`}>
            <div
              ref={boardRef}
              aria-label="5 by 5 letter grid"
              className="relative grid touch-none gap-1 rounded-lg bg-slate-950 p-1 select-none"
              onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHoveredLetterIndex(null) }}
              onPointerMove={(event) => { if (event.pointerType === 'mouse') highlightAt(event.clientX, event.clientY) }}
              role="grid"
              style={{
                gridTemplateColumns: 'repeat(5, var(--cell-size))',
                gridTemplateRows: 'repeat(5, var(--cell-size))',
              }}
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-4 top-0 grid h-full w-3 grid-rows-5 gap-1 py-1">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div className="flex items-center justify-center" key={row}>
                    {row % 2 === 0 && <WordIndicator status={rowStatus[row as 0 | 2 | 4]} />}
                  </div>
                ))}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-4 left-0 grid h-3 w-full grid-cols-5 gap-1 px-1">
                {[0, 1, 2, 3, 4].map((col) => (
                  <div className="flex items-center justify-center" key={col}>
                    {col % 2 === 0 && <WordIndicator status={colStatus[col as 0 | 2 | 4]} />}
                  </div>
                ))}
              </div>
              {board.map((cell, index) => (
                <DroppableCell
                  cell={hideLetters && !cell.isBlackSquare ? { ...cell, baseLetter: 'X' } : cell}
                  colors={boardColors[index]}
                  currentModifier={boardShifts[index]}
                  key={cell.id}
                  previewOutline={previewOutlines[index] && outlinedOmino
                    ? { edges: previewOutlines[index], colorClass: outlinedOmino.colorClass }
                    : undefined}
                />
              ))}
              {ominoes
                .filter((omino) => omino.boardPosition !== undefined)
                .map((omino) => (
                  <DraggableOmino
                    disabled={disabled || isWin}
                    key={omino.id}
                    omino={omino}
                    undoTarget={omino.id === undoTargetId}
                  />
                ))}
              <div aria-hidden="true" className="pointer-events-none absolute inset-1 z-[35] grid grid-cols-5 grid-rows-5 gap-1">
                {scorePops.filter((pop) => !pop.bonus).map((pop) => (
                  <div className="relative" key={pop.id} style={{ gridColumn: pop.x + 1, gridRow: pop.y + 1 }}>
                    <span
                      className={`rush-score-pop rush-score-pop-${pop.drift} absolute left-1/2 top-1/2 whitespace-nowrap text-emerald-600 ${pop.bonus ? 'text-4xl' : 'text-3xl'}`}
                      onAnimationEnd={(event) => {
                        if (event.target === event.currentTarget) {
                          setScorePops((current) => current.filter((item) => item.id !== pop.id))
                        }
                      }}
                    >
                      <span className="rush-score-wobble">{pop.bonus ? '+10' : '+1'}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {!hideLetters && wordStatus[0] !== 'hidden' && <ul aria-label="Word statuses" className="sr-only">
              {wordStatus.map((status, index) => (
                <li key={index}>
                  {index < 3 ? `Row ${index * 2 + 1}` : `Column ${(index - 3) * 2 + 1}`}:{' '}
                  {status === 'valid' ? 'valid word'
                    : status === 'modified' ? 'changed, not a valid word'
                      : status === 'invalid' ? 'not a valid word, all pieces placed'
                        : 'not a valid word'}
                </li>
              ))}
            </ul>}
          </section>

          <div className="game-piece-panel flex w-full max-w-sm flex-col items-center gap-2 md:w-80 md:landscape:pb-4">
            <div className={`game-control-row relative flex w-full items-center gap-2 ${mode === 'daily' ? 'daily-control-row' : ''}`}>
              <div className="game-piece-buttons flex min-w-0 flex-1 flex-wrap items-center justify-start gap-2">
                {mode === 'arcade' && rushIdle ? (
                  <button
                    className={`game-piece-control absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-lg border-0 border-black/50 px-2 py-1 text-sm font-extrabold shadow-lg disabled:opacity-40 sm:px-3 sm:text-base ${startButtonBg ? '' : buttonColorClass}`}
                    disabled={startDisabled}
                    onClick={onStartRush}
                    style={startButtonBg ? { backgroundColor: startButtonBg } : undefined}
                    type="button"
                  >
                    {startLabel}
                  </button>
                ) : (
                  <>
                    {unlockedOnBoard.map((omino) => (
                      <button
                        className="game-piece-control rounded-lg border-3 border-black/50 border-dashed px-2 py-1 text-sm font-semibold text-slate-950 disabled:opacity-40 sm:px-3 sm:text-base"
                        disabled={disabled || isWin || activeId !== null}
                        key={omino.id}
                        onClick={() => handleLock(omino.id)}
                        style={{ backgroundColor: getOminoColor(omino.colorClass) }}
                        type="button"
                      >
                        LOCK {unlockedOnBoard.length > 1 ? `(${omino.id})` : ''}
                      </button>
                    ))}
                    {floatingOmino ? (
                      <button
                        className="game-piece-control rounded-lg border-3 border-black/50 border-dashed px-2 py-1 text-sm font-semibold text-slate-950 disabled:opacity-40 sm:px-3 sm:text-base"
                        disabled={disabled || isWin || activeId !== null}
                        onClick={handleRecall}
                        type="button"
                      >
                        RECALL
                      </button>
                    ) : (
                      <button
                        className={`game-piece-control rounded-lg border-3 border-black/50 px-2 py-1 text-sm font-extrabold disabled:invisible sm:px-3 sm:text-base ${
                          undoTarget ? 'undo-target text-slate-950' : 'bg-white'
                        }`}
                        disabled={disabled || isWin || lockedSequence.length === 0 || activeId !== null}
                        onClick={handleUndo}
                        style={undoTarget ? { backgroundColor: getOminoColor(undoTarget.colorClass) } : undefined}
                        type="button"
                      >
                        UNLOCK
                      </button>
                    )}
                  </>
                )}
              </div>
              <div
                aria-label={mode === 'arcade' && !finalBoard ? `Time remaining: ${formatTime(timeLeft)}` : undefined}
                className={`game-counter relative shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-2xl font-extrabold tabular-nums ${mode === 'arcade' && !finalBoard && timeLeft < 10 ? 'bg-red-600 text-white shadow-lg shadow-red-600/30' : finalBoard ? 'bg-amber-200 text-slate-950' : 'bg-transparent text-slate-950'}`}
                style={mode === 'arcade' ? { fontFamily: '"Google Sans Code", monospace' } : undefined}
              >
                {mode === 'arcade' ? (
                  <span className="grid items-center text-center">
                    <span className="invisible col-start-1 row-start-1 font-sans text-xs">Final Board!</span>
                    <span className="invisible col-start-1 row-start-1">00:00</span>
                    {finalBoard
                      ? <span className="col-start-1 row-start-1 font-sans text-xs" role="status">Final Board!</span>
                      : <span className="col-start-1 row-start-1">{formatTime(timeLeft)}</span>}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <UnlockIcon />
                    <span className="sr-only">Unlocks: </span>
                    {dailyUndos}
                  </span>
                )}
                {mode === 'arcade' && timeBonus && (
                  <span
                    aria-label={`Bonus ${timeBonus.seconds} seconds`}
                    className="arcade-time-bonus absolute left-1/2 top-0 whitespace-nowrap text-emerald-700"
                    key={timeBonus.id}
                    onAnimationEnd={onTimeBonusEnd}
                  >+{timeBonus.seconds}s</span>
                )}
              </div>
            </div>
            <section
              aria-label="Piece tray"
              className={`piece-tray relative w-full rounded-xl border px-2 py-6 shadow-[inset_0_2px_6px_rgba(15,23,42,0.1)] ${mode === 'arcade' ? 'arcade-piece-tray' : 'daily-circle-tray border-slate-300/80 bg-slate-100/80 md:landscape:flex-1'}`}
              style={trayStyle}
              tabIndex={0}
            >
              {mode === 'daily' && <div aria-hidden="true" className="grid md:hidden">
                {trayLayouts.map((layout, index) => (
                  <div className="tray-layout invisible col-start-1 row-start-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-8" key={index}>
                    {layout.map((omino) => {
                      const width = Math.max(...omino.cells.map((cell) => cell.x)) + 1
                      const height = Math.max(...omino.cells.map((cell) => cell.y)) + 1
                      return (
                        <div
                          key={omino.id}
                          style={{
                            width: `calc(${width} * var(--tray-cell-size) + ${(width - 1) * 4}px)`,
                            height: `calc(${height} * var(--tray-cell-size) + ${(height - 1) * 4}px)`,
                          }}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>}
              <div className={`piece-tray-content absolute inset-x-[9px] inset-y-[25px] ${mode === 'arcade' ? 'arcade-tray-content flex items-center justify-center gap-x-3' : 'flex flex-wrap content-center items-center justify-center               gap-x-3 gap-y-8'}`} ref={trayRef}>
                              {trayOminoes.map((omino, trayIndex) => (
                  <div
                                  className={mode === 'daily' ? 'tray-circle-item' : undefined}
                    data-tray-omino-id={omino.id}
                    key={omino.id}
                                  style={mode === 'daily' ? getTraySlotStyle(omino, trayIndex, trayOminoes.length) : undefined}
                  >
                    <DraggableOmino
                      disabled={disabled || isWin || floatingOmino !== undefined}
                      dimmed={floatingOmino !== undefined}
                      omino={omino}
                    />
                  </div>
                ))}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[35]">
                {scorePops.filter((pop) => pop.bonus).map((pop) => (
                  <span
                    className={`rush-score-pop rush-score-pop-${pop.drift} absolute left-1/2 top-1/2 whitespace-nowrap text-4xl text-emerald-600`}
                    key={pop.id}
                    onAnimationEnd={(event) => {
                      if (event.target === event.currentTarget) {
                        setScorePops((current) => current.filter((item) => item.id !== pop.id))
                      }
                    }}
                  >
                    <span className="rush-score-wobble">+10</span>
                  </span>
                ))}
              </div>
            </section>
          </div>
        </div>
        {mode === 'arcade' && (
          <div className={`flex justify-center gap-2 ${!rushPlaying ? 'invisible' : ''}`}>
            <button
              className="rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!canSkip || disabled || isWin || activeId !== null}
              onClick={onSkip}
              type="button"
            >
              Skip Board
            </button>
            <button
              className="rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!rushPlaying || activeId !== null}
              onClick={onAbort}
              type="button"
            >
              End Run
            </button>
          </div>
        )}
      </div>
      <DragOverlay
        dropAnimation={null}
        modifiers={[positionOverlay]}
        zIndex={40}
        style={{
          pointerEvents: 'none',
          width: dragGeometry?.width,
          height: dragGeometry?.height,
        }}
      >
        {activeOmino ? <OminoOverlay omino={activeOmino} /> : null}
      </DragOverlay>
      {perfectCelebration && (
        <PerfectCelebration
          key={perfectCelebration.id}
          onComplete={() => setPerfectCelebration(null)}
          origin={perfectCelebration.origin}
        />
      )}
    </DndContext>
  )
}

export default App
