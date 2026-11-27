import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'

test('alphabet reference highlights the current letter and its neighbors across wrap-around', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'shift-grid-alphabet-'))
  try {
    const server = await createServer({
      cacheDir,
      configFile: false,
      plugins: [react()],
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    })
    try {
      const { AlphabetHelper } = await server.ssrLoadModule('/src/AlphabetHelper.tsx')
      function render(activeLetter) {
        const html = renderToStaticMarkup(createElement(AlphabetHelper, { activeLetter }))
        const spans = [...html.matchAll(/<span aria-hidden="true" class="([^"]*)">([A-Z])<\/span>/g)]
        assert.equal(spans.map((span) => span[2]).join(''), 'XYZABCDEFGHIJKLMNOPQRSTUVWXYZABC')
        assert.match(html, /aria-label="Alphabet reference: X Y Z, A through Z, A B C\."/)
        return spans.map((span) => span[1])
      }

      assert.equal(render(null).filter((classes) => classes.includes('bg-')).length, 0)
      for (const [letter, center] of [['A', 3], ['M', 15], ['Z', 28]]) {
        const classes = render(letter)
        assert.deepEqual(classes.map((value, index) => value.includes('bg-') ? index : -1)
          .filter((index) => index >= 0), [center - 2, center - 1, center, center + 1, center + 2])
        assert.match(classes[center], /bg-slate-800/)
        assert.match(classes[center - 2], /bg-rose-100/)
        assert.match(classes[center - 1], /bg-rose-100/)
        assert.match(classes[center + 1], /bg-emerald-100/)
        assert.match(classes[center + 2], /bg-emerald-100/)
      }
    } finally {
      await server.close()
    }
  } finally {
    await rm(cacheDir, { recursive: true, force: true })
  }
})
