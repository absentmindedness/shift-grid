import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { shiftLetter } from '../src/utils/engine.ts'

test('reel descends from Z to A and targets shifted letters in the reversed direction', async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  })
  try {
    const { LetterReel } = await server.ssrLoadModule('/src/LetterReel.tsx')
    function render(baseLetter, currentModifier) {
      const html = renderToStaticMarkup(createElement(LetterReel, { baseLetter, currentModifier }))
      const letters = [...html.matchAll(/>([A-Z])<\/span>/g)].map((match) => match[1])
      const transform = html.match(/translateY\(calc\(-100% \/ (\d+) \* ([\d.]+)\)\)/)
      assert.ok(transform)
      assert.equal(Number(transform[1]), letters.length)
      return { letters, index: Number(transform[2]) - 0.5 }
    }

    const initial = render('M', 0)
    assert.equal(initial.letters.slice(0, 26).join(''), 'ZYXWVUTSRQPONMLKJIHGFEDCBA')
    assert.equal(render('M', 1).index, initial.index - 1)
    assert.equal(render('M', -1).index, initial.index + 1)

    for (const letter of ['A', 'M', 'Z']) {
      for (const modifier of [-1000, -27, -2, -1, 0, 1, 2, 27, 1000]) {
        const { letters, index } = render(letter, modifier)
        assert.equal(letters[index], shiftLetter(letter, modifier), `${letter} shifted by ${modifier}`)
      }
    }
  } finally {
    await server.close()
  }
})
