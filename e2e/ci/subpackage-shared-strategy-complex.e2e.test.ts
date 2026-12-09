/* eslint-disable e18e/ban-dependencies -- e2e 测试需要 execa 驱动 CLI 构建。 */
import { fs } from '@weapp-core/shared/node'
import { execa } from 'execa'
import { fdir } from 'fdir'
import path from 'pathe'
import { describe, expect, it } from 'vitest'

const CLI_PATH = path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js')

type SharedStrategy = 'duplicate' | 'hoist'

interface FixtureCase {
  id: string
  appRoot: string
  subOnlyMarker: string
  npmSubOnlyMarker: string
  singleNpmMarker: string
  singleNpmRoot: string
  subOnlyRoots: string[]
  duplicateSubOnlyKind: 'subpackage-shared' | 'flattened-shared'
  pairMarker: string
  pairRoots: string[]
  pairBehavior: 'subpackage-shared-vs-hoist' | 'runtime-chain'
}

const fixtureCases: FixtureCase[] = [
  {
    id: 'complex-a',
    appRoot: path.resolve(import.meta.dirname, '../../e2e-apps/subpackage-shared-strategy-complex-a'),
    subOnlyMarker: '__SP_COMPLEX_A_SUB_ONLY__',
    npmSubOnlyMarker: '__SP_COMPLEX_A_NPM_SUB_ONLY__',
    singleNpmMarker: '__SP_COMPLEX_A_NPM_SINGLE__',
    singleNpmRoot: 'item',
    subOnlyRoots: ['item', 'user', 'report'],
    duplicateSubOnlyKind: 'subpackage-shared',
    pairMarker: '__SP_COMPLEX_A_PAIR_ONLY__',
    pairRoots: ['item', 'user'],
    pairBehavior: 'subpackage-shared-vs-hoist',
  },
  {
    id: 'complex-b',
    appRoot: path.resolve(import.meta.dirname, '../../e2e-apps/subpackage-shared-strategy-complex-b'),
    subOnlyMarker: '__SP_COMPLEX_B_CLUSTER__',
    npmSubOnlyMarker: '__SP_COMPLEX_B_NPM_SUB_ONLY__',
    singleNpmMarker: '__SP_COMPLEX_B_NPM_SINGLE__',
    singleNpmRoot: 'beta',
    subOnlyRoots: ['alpha', 'beta', 'gamma'],
    duplicateSubOnlyKind: 'flattened-shared',
    pairMarker: '__SP_COMPLEX_B_EDGE__',
    pairRoots: ['alpha', 'gamma'],
    pairBehavior: 'subpackage-shared-vs-hoist',
  },
]

const sharedStrategies: SharedStrategy[] = ['duplicate', 'hoist']

function isRootCommonChunk(file: string) {
  return /^common(?:\.\d+)?\.js$/.test(file)
    || file === 'app.js'
    || /^weapp-vendors\/.+\.js$/.test(file)
}

function isInSubpackageRoot(file: string, root: string) {
  return file.startsWith(`subpackages/${root}/`)
}

async function collectReachableFiles(distRoot: string, entry: string) {
  const pending = [entry]
  const visited = new Set<string>()
  while (pending.length) {
    const file = pending.pop()!
    if (visited.has(file)) {
      continue
    }
    visited.add(file)
    const source = await fs.readFile(path.join(distRoot, file), 'utf8')
    for (const match of source.matchAll(/require\((['"])(\.[^'"]+\.js)\1\)/g)) {
      const request = match[2]!
      const dependency = path.normalize(path.join(path.dirname(file), request)).replaceAll('\\', '/')
      expect(await fs.pathExists(path.join(distRoot, dependency)), `${file} resolves ${request}`).toBe(true)
      pending.push(dependency)
    }
  }
  return visited
}

async function expectMarkerReachableFromRoots(
  distRoot: string,
  markerFiles: string[],
  roots: string[],
  label: string,
) {
  const reachableByRoot = new Map<string, Set<string>>()
  for (const root of roots) {
    reachableByRoot.set(root, await collectReachableFiles(distRoot, `subpackages/${root}/index.js`))
  }
  const reachableRoots = roots.filter(root => markerFiles.some(file => reachableByRoot.get(root)!.has(file)))
  expect(reachableRoots.sort(), label).toEqual([...roots].sort())
  return new Map(markerFiles.map(file => [file, roots.filter(root => reachableByRoot.get(root)!.has(file))]))
}

async function runBuild(appRoot: string, outDir: string, strategy: SharedStrategy) {
  await execa('node', [
    CLI_PATH,
    'build',
    appRoot,
    '--platform',
    'weapp',
    '--skipNpm',
    '--config',
    path.join(appRoot, 'weapp-vite.config.ts'),
  ], {
    cwd: appRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      WEAPP_CHUNK_STRATEGY: strategy,
      WEAPP_CHUNK_OUTDIR: outDir,
    },
  })
}

async function scanFiles(root: string) {
  // eslint-disable-next-line new-cap
  const fd = new fdir({
    relativePaths: true,
    pathSeparator: '/',
  })

  return (await fd.crawl(root).withPromise()).sort()
}

async function collectMarkerLocations(root: string, markers: string[]) {
  const files = await scanFiles(root)
  const jsFiles = files.filter(file => file.endsWith('.js'))
  const locations: Record<string, string[]> = {}
  markers.forEach((marker) => {
    locations[marker] = []
  })

  await Promise.all(
    jsFiles.map(async (file) => {
      const content = await fs.readFile(path.resolve(root, file), 'utf8')
      for (const marker of markers) {
        if (content.includes(marker)) {
          locations[marker].push(file)
        }
      }
    }),
  )

  return { files, locations }
}

describe('e2e subpackage sharedStrategy complex matrix', { concurrent: false }, () => {
  it('keeps subpackage shared chunk routing stable under duplicate/hoist in complex graphs', async () => {
    for (const fixture of fixtureCases) {
      const distRoot = path.resolve(fixture.appRoot, 'dist-matrix')
      await fs.remove(distRoot)

      for (const strategy of sharedStrategies) {
        const outDir = path.join('dist-matrix', strategy)
        const outDirAbs = path.resolve(fixture.appRoot, outDir)

        await fs.remove(outDirAbs)
        await runBuild(fixture.appRoot, outDir, strategy)

        const markers = [fixture.subOnlyMarker, fixture.npmSubOnlyMarker, fixture.singleNpmMarker, fixture.pairMarker]
        const { locations } = await collectMarkerLocations(outDirAbs, markers)

        const subOnlyLocations = locations[fixture.subOnlyMarker]
        const npmSubOnlyLocations = locations[fixture.npmSubOnlyMarker]
        const singleNpmLocations = locations[fixture.singleNpmMarker]
        const pairLocations = locations[fixture.pairMarker]

        expect(singleNpmLocations.length, `[${fixture.id}] single npm marker emitted`).toBeGreaterThan(0)
        expect(singleNpmLocations.some(isRootCommonChunk), `[${fixture.id}] single npm in root common`).toBe(false)
        expect(
          singleNpmLocations.every(file => isInSubpackageRoot(file, fixture.singleNpmRoot)),
          `[${fixture.id}] single npm confined to ${fixture.singleNpmRoot}`,
        ).toBe(true)

        if (strategy === 'duplicate') {
          expect(subOnlyLocations.some(isRootCommonChunk), `[${fixture.id}] duplicate subOnly`).toBe(false)
          expect(npmSubOnlyLocations.some(isRootCommonChunk), `[${fixture.id}] duplicate npm subOnly`).toBe(false)
          const subOnlyReachability = await expectMarkerReachableFromRoots(outDirAbs, subOnlyLocations, fixture.subOnlyRoots, `[${fixture.id}] duplicate subOnly reachability`)
          const npmReachability = await expectMarkerReachableFromRoots(outDirAbs, npmSubOnlyLocations, fixture.subOnlyRoots, `[${fixture.id}] duplicate npm subOnly reachability`)

          if (fixture.duplicateSubOnlyKind === 'subpackage-shared') {
            expect(subOnlyLocations).toHaveLength(fixture.subOnlyRoots.length)
            expect(npmSubOnlyLocations).toHaveLength(fixture.subOnlyRoots.length)
            expect([...subOnlyReachability.values()].every(roots => roots.length === 1)).toBe(true)
            expect([...npmReachability.values()].every(roots => roots.length === 1)).toBe(true)
          }
          else {
            expect(subOnlyLocations).toHaveLength(1)
            expect(npmSubOnlyLocations).toHaveLength(1)
            expect([...subOnlyReachability.values()]).toEqual([fixture.subOnlyRoots])
            expect([...npmReachability.values()]).toEqual([fixture.subOnlyRoots])
          }

          if (fixture.pairBehavior === 'subpackage-shared-vs-hoist') {
            expect(pairLocations.some(isRootCommonChunk), `[${fixture.id}] duplicate pair`).toBe(false)
            const pairReachability = await expectMarkerReachableFromRoots(outDirAbs, pairLocations, fixture.pairRoots, `[${fixture.id}] duplicate pair reachability`)
            expect([...pairReachability.values()].every(roots => roots.every(root => fixture.pairRoots.includes(root)))).toBe(true)
          }
          else {
            await expectMarkerReachableFromRoots(outDirAbs, pairLocations, fixture.pairRoots, `[${fixture.id}] duplicate runtime-chain reachability`)
          }
        }
        else {
          expect(subOnlyLocations.length > 0 && subOnlyLocations.every(isRootCommonChunk), `[${fixture.id}] hoist subOnly`).toBe(true)
          expect(npmSubOnlyLocations.length > 0 && npmSubOnlyLocations.every(isRootCommonChunk), `[${fixture.id}] hoist npm subOnly`).toBe(true)

          if (fixture.pairBehavior === 'subpackage-shared-vs-hoist') {
            expect(pairLocations.some(isRootCommonChunk), `[${fixture.id}] hoist pair`).toBe(true)
          }
          else {
            await expectMarkerReachableFromRoots(outDirAbs, pairLocations, fixture.pairRoots, `[${fixture.id}] hoist runtime-chain reachability`)
          }
        }
      }

      await fs.remove(distRoot)
    }
  }, 10 * 60_000)
})
