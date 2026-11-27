import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'

test('covered cells show shift direction and cancellation in the appropriate corners', async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  })
  try {
    const { DroppableCell } = await server.ssrLoadModule('/src/DroppableCell.tsx')
    const cell = { id: 'cell', x: 0, y: 0, baseLetter: 'A', isBlackSquare: false }
    const render = (currentModifier) => renderToStaticMarkup(createElement(DroppableCell, { cell, currentModifier }))
    const top = /absolute top-0 left-0 z-30/g
    const bottom = /absolute right-0 bottom-0 z-30/g

    assert.equal((render(null).match(top) ?? []).length, 0)
    assert.equal((render(1).match(top) ?? []).length, 1)
    assert.equal((render(1).match(bottom) ?? []).length, 0)
    assert.equal((render(-1).match(top) ?? []).length, 0)
    assert.equal((render(-1).match(bottom) ?? []).length, 1)
    const cancelled = render(0)
    assert.equal((cancelled.match(top) ?? []).length, 1)
    assert.equal((cancelled.match(bottom) ?? []).length, 1)
    assert.equal((cancelled.match(/class="text-sm">=<\/span>/g) ?? []).length, 2)
    assert.doesNotMatch(renderToStaticMarkup(createElement(DroppableCell, {
      cell: { ...cell, isBlackSquare: true, baseLetter: '' },
      currentModifier: 0,
    })), /class="text-sm">=/)
  } finally {
    await server.close()
  }
})
