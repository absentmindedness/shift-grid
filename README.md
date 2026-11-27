# enSHIFTification

A 5×5 crossword-meets-polyomino word puzzle, built for Game Off 2026 on itch.io

**[Play it on itch.io](https://absentmindedness.itch.io/enshiftification)**

## How it works

You're given a scrambled 5×5 crossword grid (six intersecting 5-letter words) and a set of coloured polyomino pieces ("Ominoes"). Each Omino carries a Caesar-shift modifier (`-2`, `-1`, `+1`, or `+2`).

1. **Drag** Ominoes onto the grid to shift the letters underneath them (`Z + 1 → A`).
2. **Overlap** pieces to stack their shifts.
3. **Lock** a piece once you're happy with it. In Daily mode, you can Unlock pieces if you change your mind—but it'll show up on your score card.

## Game Modes

* **Daily Puzzle:** One seeded 4-Omino board per day, guaranteed to have a single unique solution. Progress (locked pieces, unlock count, and move history) is saved locally, and you can copy a spoiler-free emoji timeline when you finish.
* **2-Omino Rush:** 3 minutes on the clock to clear as many quick 2-Omino boards as you can.
* **Survival:** Starts easy and ramps up the Omino count as you clear boards. Lock valid words and finish grids to keep the timer alive.

## Under the hood

* **Stack:** React, TypeScript, Vite, Tailwind CSS, and `dnd-kit`.
* **Puzzle Generator:** Runs inside a Web Worker. It builds a valid 6-word crossword from a Zipf-filtered dictionary, places random Ominoes, applies the inverse shifts, and runs a backtracking solver to make sure the resulting board has **one and only one** valid solution.
* **Audio:** Lightweight Web Audio API buffer player with slight pitch jitter so repeated clicks and pops don't sound robotic.

## Running locally

```bash
npm install
npm run dev