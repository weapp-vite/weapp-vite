import type { CompilerContext } from '@/context'
import type { WatcherInstance } from '@/runtime/watcherPlugin'
import os from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { describe, expect, it, vi } from 'vitest'
import { createTempFixtureProject, createTestCompilerContext } from './utils'

vi.mock('@weapp-vite/web', () => ({
  weappWebPlugin: () => [],
}), { virtual: true })

interface WatcherEvent {
  code?: string
  error?: unknown
}

const WATCH_ASSERTION_TIMEOUT_MS = 90_000
const TEST_TIMEOUT_MS = 240_000

type WatcherEmitter = WatcherInstance & {
  on: (event: 'event', listener: (event: WatcherEvent) => void) => void
  off?: (event: 'event', listener: (event: WatcherEvent) => void) => void
  removeListener?: (event: 'event', listener: (event: WatcherEvent) => void) => void
}

function isWatcherEmitter(value: unknown): value is WatcherEmitter {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as { on?: unknown, close?: unknown }
  return typeof candidate.on === 'function' && typeof candidate.close === 'function'
}

async function waitForBuild(watcher: WatcherEmitter, timeoutMs = WATCH_ASSERTION_TIMEOUT_MS) {
  return new Promise<void>((resolve, reject) => {
    const seenEvents: string[] = []

    const unsubscribe = (fn: (event: WatcherEvent) => void) => {
      if (typeof watcher.off === 'function') {
        watcher.off('event', fn)
      }
      else if (typeof watcher.removeListener === 'function') {
        watcher.removeListener('event', fn)
      }
    }

    let timer: ReturnType<typeof setTimeout>
    const handler = (event: WatcherEvent) => {
      seenEvents.push(event.code ?? 'unknown')
      if (event.code === 'END' || event.code === 'BUNDLE_END') {
        clearTimeout(timer)
        unsubscribe(handler)
        resolve()
      }
      else if (event.code === 'ERROR') {
        clearTimeout(timer)
        unsubscribe(handler)
        reject(event.error ?? new Error('watch build failed'))
      }
    }

    timer = setTimeout(() => {
      unsubscribe(handler)
      reject(new Error(`watch build timed out, events seen: ${seenEvents.join(', ')}`))
    }, timeoutMs)

    watcher.on('event', handler)
  })
}

async function waitForFileContains(filePath: string, marker: string, timeoutMs = WATCH_ASSERTION_TIMEOUT_MS) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await fs.pathExists(filePath)) {
      const content = await fs.readFile(filePath, 'utf8')
      if (content.includes(marker)) {
        return
      }
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }

  throw new Error(`watch build timed out, output missing marker: ${marker}`)
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function scanJsFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch((error: unknown) => {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return []
    }
    throw error
  })
  const files: string[] = []
  for (const entry of entries) {
    const filePath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...await scanJsFiles(filePath))
      continue
    }
    if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(filePath)
    }
  }
  return files
}

describe('scanJsFiles', () => {
  it('ignores atomic output staging files without statting directory entries', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'issue-391-scan-'))
    const outputDirectory = path.join(root, 'weapp-vendors')
    await fs.mkdir(outputDirectory, { recursive: true })

    const outputFile = path.join(outputDirectory, 'request-globals.js')
    await fs.writeFile(outputFile, 'export {}')
    await fs.writeFile(`${outputFile}.weapp-vite-output-test.tmp`, 'staging output')

    const stat = vi.spyOn(fs, 'stat').mockRejectedValue(new Error('unexpected file stat'))
    try {
      await expect(scanJsFiles(root)).resolves.toEqual([outputFile])
      expect(stat).not.toHaveBeenCalled()
    }
    finally {
      stat.mockRestore()
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})

async function waitForJsFileContains(outDir: string, marker: string, timeoutMs = WATCH_ASSERTION_TIMEOUT_MS) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const files = await scanJsFiles(outDir)
    for (const filePath of files) {
      const content = await fs.readFile(filePath, 'utf8')
      if (content.includes(marker)) {
        return filePath
      }
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }

  throw new Error(`watch build timed out, js output missing marker: ${marker}`)
}

function createRequirePattern(importerPath: string, importedPath: string) {
  const relativePath = path.relative(path.dirname(importerPath), importedPath).replaceAll('\\', '/')
  const request = relativePath.startsWith('.') ? relativePath : `./${relativePath}`
  return new RegExp(`require\\((['"])${escapeRegExp(request)}\\1\\)`)
}

describe('issue #391 watch shared chunk rebuild', { concurrent: false }, () => {
  it('keeps the shared runtime chunk import after editing one importer page', async () => {
    const fixtureSource = path.resolve(__dirname, '../../../e2e-apps/github-issues')
    const tempProject = await createTempFixtureProject(fixtureSource, 'issue-391-watch')
    const cwd = tempProject.tempDir

    const ctxResult: { ctx: CompilerContext, dispose: () => Promise<void> } = await createTestCompilerContext({
      cwd,
      isDev: true,
      inlineConfig: {
        build: {
          watch: {
            chokidar: {
              usePolling: true,
              interval: 100,
            },
          },
        },
      },
    })
    ctxResult.ctx.configService.weappViteConfig.autoRoutes = {
      include: [
        'pages/issue-391/**',
        'pages/issue-391-peer/**',
      ],
    }
    ctxResult.ctx.configService.weappViteConfig.hmr = { runtime: 'classic' }

    let watcher: WatcherEmitter | undefined

    try {
      const buildResult = await ctxResult.ctx.buildService.build({ skipNpm: true })
      if (!isWatcherEmitter(buildResult)) {
        throw new Error('Expected watch mode build to return a watcher')
      }
      watcher = buildResult

      const outDir = ctxResult.ctx.configService.outDir
      const pageOutputPath = path.resolve(outDir, 'pages/issue-391/index.js')
      const peerOutputPath = path.resolve(outDir, 'pages/issue-391-peer/index.js')
      const pageSourcePath = path.resolve(cwd, 'src/pages/issue-391/index.ts')

      await waitForFileContains(pageOutputPath, 'issue-391-initial-marker')
      const sharedRuntimeOutputPath = await waitForJsFileContains(outDir, 'issue-391-shared-sentinel')
      const pageSharedImportPattern = createRequirePattern(pageOutputPath, sharedRuntimeOutputPath)
      const peerSharedImportPattern = createRequirePattern(peerOutputPath, sharedRuntimeOutputPath)

      const initialPageOutput = await fs.readFile(pageOutputPath, 'utf8')
      const initialPeerOutput = await fs.readFile(peerOutputPath, 'utf8')
      const initialSharedRuntimeOutput = await fs.readFile(sharedRuntimeOutputPath, 'utf8')

      expect(initialPageOutput).toMatch(pageSharedImportPattern)
      expect(initialPeerOutput).toMatch(peerSharedImportPattern)
      expect(initialPageOutput).not.toContain('issue-391-shared-sentinel')
      expect(initialPeerOutput).not.toContain('issue-391-shared-sentinel')
      expect(initialSharedRuntimeOutput).toContain('issue-391-shared-sentinel')

      const originalSource = await fs.readFile(pageSourcePath, 'utf8')
      const updatedSource = originalSource.replace('issue-391-initial-marker', 'issue-391-updated-marker')
      expect(updatedSource).not.toBe(originalSource)

      const buildPromise = waitForBuild(watcher)
      await fs.writeFile(pageSourcePath, updatedSource, 'utf8')
      await buildPromise
      await waitForFileContains(pageOutputPath, 'issue-391-updated-marker')
      const updatedSharedRuntimeOutputPath = await waitForJsFileContains(outDir, 'issue-391-shared-sentinel')
      const updatedPageSharedImportPattern = createRequirePattern(pageOutputPath, updatedSharedRuntimeOutputPath)
      const updatedPeerSharedImportPattern = createRequirePattern(peerOutputPath, updatedSharedRuntimeOutputPath)

      const updatedPageOutput = await fs.readFile(pageOutputPath, 'utf8')
      const updatedPeerOutput = await fs.readFile(peerOutputPath, 'utf8')
      const updatedSharedRuntimeOutput = await fs.readFile(updatedSharedRuntimeOutputPath, 'utf8')

      expect(updatedPageOutput).toContain('issue-391-updated-marker')
      expect(updatedPageOutput).toMatch(updatedPageSharedImportPattern)
      expect(updatedPeerOutput).toMatch(updatedPeerSharedImportPattern)
      expect(updatedPageOutput).not.toContain('issue-391-shared-sentinel')
      expect(updatedPeerOutput).not.toContain('issue-391-shared-sentinel')
      expect(updatedSharedRuntimeOutput).toContain('issue-391-shared-sentinel')
    }
    finally {
      await watcher?.close()
      await ctxResult.dispose()
      await tempProject.cleanup()
    }
  }, TEST_TIMEOUT_MS)
})
