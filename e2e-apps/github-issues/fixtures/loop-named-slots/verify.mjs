import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { artifactFromProject, createTestProject } from 'weapp-vite/test'
import { assertLoopScopes } from './assertLoopScopes.mjs'

test('uni-app #5534: emitted slot names are bound by their own keyed loops', async () => {
  await assertLoopScopes(path.join(import.meta.dirname, 'dist'))
})

test('each outlet receives only its namesake, including after reorder, removal and clear', async () => {
  const project = createTestProject({ artifact: artifactFromProject(import.meta.dirname) })
  try {
    const { screen, user } = await project.renderPage('/pages/slots/index')
    function assertProjection(names) {
      for (const name of ['a1', 'a2', 'a3', 'a4']) {
        const outlet = screen.getByAttribute('data-outlet', name)
        assert.equal(outlet.textContent, names.includes(name) ? name : '', `outlet ${name}`)
      }
      assert.equal(screen.queryAllByAttribute('data-slot').length, names.length)
    }
    assertProjection(['a1', 'a2', 'a3', 'a4'])
    await user.tap(screen.getByRole('button', { name: 'Reorder and remove' }))
    assertProjection(['a4', 'a2', 'a1'])
    await user.tap(screen.getByRole('button', { name: 'Clear' }))
    assertProjection([])
  }
  finally {
    await project.close()
  }
})
