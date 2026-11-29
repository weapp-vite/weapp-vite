import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { inspectSharedTaroPreparation } from './prepareState.mjs'

describe('shared Taro preparation state', () => {
  it('distinguishes a missing destination from a partial checkout', async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), 'shared-taro-preparation-'))
    try {
      await expect(inspectSharedTaroPreparation({ workspace })).resolves.toMatchObject({ status: 'missing' })
      await mkdir(path.join(workspace, '.tmp/shared-hosts'), { recursive: true })
      await expect(inspectSharedTaroPreparation({ workspace })).resolves.toMatchObject({ status: 'partial' })
    }
    finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('recognizes a checkout only after the plugin source and artifacts marker exist', async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), 'shared-taro-preparation-'))
    try {
      await mkdir(path.join(workspace, 'integrations/shared-hmr-tailwind'), { recursive: true })
      await writeFile(path.join(workspace, 'integrations/shared-hmr-tailwind/sources.json'), JSON.stringify({ taro: { revision: 'abc' } }))
      const destination = path.join(workspace, '.tmp/shared-hosts')
      await mkdir(path.join(destination, 'taro/packages/vite-plugin-taro/src'), { recursive: true })
      await writeFile(path.join(destination, 'taro/packages/vite-plugin-taro/src/index.ts'), '')
      await writeFile(path.join(destination, 'artifacts.json'), JSON.stringify({
        sources: { taro: { revision: 'abc' } },
        artifacts: [{ name: '@weapp-vite/hmr' }],
      }))
      await expect(inspectSharedTaroPreparation({ workspace })).resolves.toMatchObject({ status: 'ready' })
    }
    finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('rejects artifacts created from a different pinned source revision', async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), 'shared-taro-preparation-'))
    try {
      await mkdir(path.join(workspace, 'integrations/shared-hmr-tailwind'), { recursive: true })
      await writeFile(path.join(workspace, 'integrations/shared-hmr-tailwind/sources.json'), JSON.stringify({ taro: { revision: 'current' } }))
      const destination = path.join(workspace, '.tmp/shared-hosts')
      await mkdir(path.join(destination, 'taro/packages/vite-plugin-taro/src'), { recursive: true })
      await writeFile(path.join(destination, 'taro/packages/vite-plugin-taro/src/index.ts'), '')
      await writeFile(path.join(destination, 'artifacts.json'), JSON.stringify({
        sources: { taro: { revision: 'stale' } },
        artifacts: [{ name: '@weapp-vite/hmr' }],
      }))

      await expect(inspectSharedTaroPreparation({ workspace })).resolves.toMatchObject({ status: 'partial' })
    }
    finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })
})
