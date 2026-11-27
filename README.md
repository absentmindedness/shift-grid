# ShiftGrid

A React, TypeScript, and Vite spatial word puzzle. Choose the four-piece Daily
puzzle or an Arcade mode.

## Development

```sh
npm install
npm run dev
```

On first load, the title animation plays while the Daily puzzle is generated.
The game appears after a short pause and once the puzzle is ready; generation
errors offer a retry. The How to Play guide opens on the first visit and can be
reopened with the header's **?** button. During an active Arcade run it pauses
the timer and obscures the grid. The speaker button mutes or unmutes sound and
remembers the preference locally.

Sound effects are configured in `src/soundConfig.ts`; set an event's `file` to
one of the listed files in `public/sounds/`, or `null` to leave it silent.
Sounds preload after the first interaction and use Vite's base path. The first
sound may wait for its file to load; later plays use cached audio. Arcade's
`boardReset` sound is used when **Skip Board** requests another board.
`ominoSnap` plays when a dragged piece previews a new grid position.
On devices that support vibration, picking up, snapping and dropping a piece
and the final timer ticks also provide haptic feedback, even when sound is muted.

Use a pointer to drag an omino from the tray onto the board. The grabbed square
stays under the pointer and determines how the piece lands. Letters preview
the shift even when the pointer is in the small gaps between grid cells. Gaps
between a piece's squares can also be used to pick it up.
While dragging over the board, the translucent piece gently blurs the grid and
a colored outline marks the piece's full
footprint without borders between neighboring squares.
The shift uses scrolling letter reels while the piece is dragged over the board,
including at the edges. Reels smoothly expand to the cell's full height and
shrink their letters while scrolling to reveal the surrounding letters.
Hover over a letter, or touch and drag across the board, to highlight it and its two neighbors in each direction
on the alphabet reference above the board, including across the wrap-around.
The Daily tray wraps its pieces on narrow screens. The Arcade tray keeps its
pieces in one row, reducing their size if necessary to fit. Both add a little
extra space between pieces when room permits and keep a stable
height as pieces are placed or returned. Arcade scales its board and tray to
fit short screens and places them side by side in landscape. Tinted arrows on
pieces in the tray and while dragging show their direction and
shift magnitude. On covered letter cells, black arrows show the combined shift (up at
the top-left, down at the bottom-right), with `=` in both corners indicating cancellation.
Drops outside the board or extending beyond its edges return the piece to the
tray. Placed pieces can be dragged again until locked with **Lock Piece**.
The tray is disabled while an unlocked piece is on the board.
The lock and recall controls are above the tray.
**Recall shape** returns the floating piece without changing locks.
When no piece is floating, **Unlock** is shown if a lock can be undone; it
returns the crosshatched, most recently locked piece to the tray. It can be
repeated until all locks are undone. Black squares do not contain letters and remain dark when covered; if
pieces overlap, their modifiers add together on shared letter cells.
Word lights are green for valid words, amber for changed invalid words, and red
for invalid words once all pieces are placed. By default, the lights are off
while a piece is being dragged or is floating; they update when it is locked
or returned. Set `LIVE_WORD_INDICATORS` in `src/config.ts` to `true` to keep
them active, including during drag previews.

Lock all pieces to check the three full horizontal rows and three full vertical
columns against the generated puzzle's dictionary. In Daily, only using **Unlock**
counts toward the unlock counter; recalling or dragging back a floating piece does not.
Daily locked placements, unlock count, and lock/unlock timeline are saved locally
after each lock or unlock. A floating, unlocked piece returns to the tray after
refreshing. The solved board is saved too.
**Copy Result** shares a spoiler-free summary; older saved results without a
timeline are marked "Timeline unavailable". Older solved results did not save
placements, so their completed boards cannot be restored. Unfinished Daily
progress is retained when switching modes during the current session.
The displayed date follows the Daily puzzle's UTC date, and an open-padlock
icon marks the undo count beside the piece controls.

Arcade shows the title animation while generating the first puzzle and opens
the game when both are ready (unless reduced motion is enabled). The title
stays visible during play except in mobile portrait, where the help and sound
buttons remain available. Subsequent puzzles are prepared in the background.
Locking a piece earns one point for each valid word not previously
scored on that board, including words outside the intended solution. When all
six words are valid on a lock, the board clears for a ten-point bonus. Unlocking
and re-locking pieces cannot earn points again for the same word on that board.
**Skip board** moves to the next puzzle without increasing the score; the timer
continues while the next puzzle is prepared. Each Arcade mode has its own saved
personal best. In **2-Omino Blitz**, play for three minutes, then finish the
current board. In **3-Omino Survival**, start with 90 seconds and earn three
seconds per newly scored word and 15 seconds per cleared board; the run ends
immediately when time runs out. **End Run** pauses the timer and obscures the
grid while you choose whether to resume or finish; on a Blitz final board, it
finishes immediately without confirmation. The timer sits beside the
piece controls, gains a red background and shadow below 15 seconds, and is
replaced by "Final Board!" when Blitz time expires. Leaving an active Arcade run
also records its score. The board's letters are hidden behind Xs until a run
starts. Finished runs have a **Copy Result** button for a spoiler-free score
and boards-cleared summary. Set `ENABLE_ARCADE` in `src/config.ts` to `false` to hide Arcade.
Set `DEBUG_PUZZLE_SOLUTION` in `src/config.ts` to `true` to log each generated
browser puzzle's initial and solved grids, words, and omino placements to the
console. Placement coordinates are zero-based, with `x` as the column and `y`
as the row. Arcade also generates future boards in the background, so their
solutions are logged in advance.
For a random Daily-style debug puzzle, hold left Ctrl and left Shift while
clicking **Daily**. Its progress is not saved or shared as the Daily result;
click **Daily** normally to return to today's puzzle.

## Build

```sh
npm run build
```

Run the engine checks with `npm test` (Node.js 22.18 or newer).

## Puzzle generation

The daily seed combines the UTC date, `GENERATOR_VERSION`, and
`DICTIONARY_LOCALE`. With the same generator and dictionary data, all players
get the same four-piece puzzle. Arcade puzzles use random seeds and the selected
mode's piece count.
Target words have a Zipf score of at least `DAILY_MIN_ZIPF` for Daily, or the
mode's `minZipf` for Arcade, and their definitions must not contain
`FLAG_PROFANITY`. The full dictionary is still used to check valid words and
puzzle uniqueness.
The optional `minOverlappingCells` setting requires that many letter cells
to be covered by at least two pieces in the solution; black squares do not
count. Daily uses `DAILY_MIN_OVERLAPPING_CELLS` and each Arcade mode has its
own setting in `src/config.ts`. The optional `minTripleOverlappingCells`
similarly counts letter cells covered by at least three pieces (including
cells covered by more than three). Daily uses
`DAILY_MIN_TRIPLE_OVERLAPPING_CELLS`, currently one; Arcade defaults to zero.
Increment `GENERATOR_VERSION` when changing either Daily setting to keep
saved Daily results tied to the correct puzzle.
Each Arcade mode's `maxValidWords` limits the number of valid word lines on
the initial board, including solution words; repeated words count once per
line. Blitz allows one and Survival allows none. Daily allows none.

The shared generator accepts an optional `date` for puzzle metadata. If omitted,
it uses a leading YYYY-MM-DD in the seed, or 1970-01-01 for other seeds.

To generate a JSON puzzle using Node.js 22.18 or newer, run:

```sh
npm run generate
```

The CLI uses the same daily seed and skips generation if today's saved puzzle
has the current `GENERATOR_VERSION` and four pieces.
Generation logs the target words and modifiers, which reveal the solution.
To specify a date or a dictionary file, run the script directly:

```sh
node --experimental-strip-types scripts/generate-puzzle.ts --date=2026-11-17 --dictionary=words.txt
```

If today's saved puzzle has the current version and piece count, generation is
skipped even when specifying a different date or dictionary.

The optional dictionary accepts a word list or Hunspell `.dic` file. By default
the generator uses the configured locale's bundled dictionary. It uses only
five-letter ASCII base entries: Hunspell affix flags are removed, not expanded.
Custom dictionaries are used directly without a definitions-based profanity filter.
Pieces shift letters by -2, -1, +1, or +2; each puzzle includes at least one
larger shape, such as a four-cell bar or a 3-by-3 square. Every distinct
rotation of each available shape can be generated. Piece colours use a
random starting offset in the palette, wrapping around without duplicates.
Uniqueness is relative to that filtered dictionary and counts different
placements of identified pieces separately, including placements over black
squares. Generation stops with an error if no puzzle is found within the
attempt limit.

The command writes `src/data/current-puzzle.json` with the date, version,
25-cell board, unplaced pieces, and six answers. The browser does not read this
file; it generates its own puzzle from the bundled dictionary and definitions.

The default dictionary is derived from SCOWL via `dictionary-en-gb`; its licence
is included at `public/dictionary-en-gb-license.txt`.
