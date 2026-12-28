import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assertArchitectureInvariants,
  collectArchitectureInvariantViolations,
} from './architectureInvariants.ts'

const REPO_ROOT = path.resolve(import.meta.dirname, '../..')

async function withTempRepo(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-arch-invariants-'))
  try {
    await run(root)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe('architectureInvariants', () => {
  it('passes all static architecture invariants on the live repository', async () => {
    const violations = await collectArchitectureInvariantViolations(REPO_ROOT)
    expect(violations).toEqual([])
    await expect(assertArchitectureInvariants(REPO_ROOT)).resolves.toBeUndefined()
  }, 15_000)

  it('catches unregistered ast-native tests and orphaned manifest suites', async () => {
    await withTempRepo(async (root) => {
      await mkdir(path.join(root, 'packages/ast-native/test'), { recursive: true })
      await writeFile(
        path.join(root, 'packages/ast-native/correctness.manifest.json'),
        JSON.stringify({
          schemaVersion: 1,
          suites: [
            { file: 'test/existing.test.ts', minimumAssertions: 1 },
            { file: 'test/deleted.test.ts', minimumAssertions: 1 },
          ],
        }),
      )
      await writeFile(path.join(root, 'packages/ast-native/test/existing.test.ts'), 'export {}\n')
      await writeFile(path.join(root, 'packages/ast-native/test/unregistered.fuzz.test.ts'), 'export {}\n')

      const violations = await collectArchitectureInvariantViolations(root)
      expect(violations).toEqual([
        expect.objectContaining({
          rule: 'native-manifest-coverage',
          file: 'packages/ast-native/test/unregistered.fuzz.test.ts',
        }),
        expect.objectContaining({
          rule: 'native-manifest-coverage',
          file: 'packages/ast-native/correctness.manifest.json',
        }),
      ])
    })
  })

  it('catches TLA models missing from reviewed.json or semantics.json', async () => {
    await withTempRepo(async (root) => {
      await mkdir(path.join(root, 'scripts/tla'), { recursive: true })
      await mkdir(path.join(root, 'packages/weapp-vite/src/runtime'), { recursive: true })
      await writeFile(path.join(root, 'scripts/tla/reviewed.json'), JSON.stringify({}))
      await writeFile(path.join(root, 'scripts/tla/semantics.json'), JSON.stringify({}))
      await writeFile(path.join(root, 'packages/weapp-vite/src/runtime/demo.tla.ts'), 'export {}\n')

      const violations = await collectArchitectureInvariantViolations(root)
      expect(violations.filter(v => v.rule === 'tla-model-registration')).toHaveLength(2)
      await expect(assertArchitectureInvariants(root)).rejects.toThrow('tla-model-registration')
    })
  })

  it('catches machine-specific absolute paths and oversized production files while exempting tests', async () => {
    await withTempRepo(async (root) => {
      const srcDir = path.join(root, 'packages/weapp-vite/src/runtime')
      await mkdir(srcDir, { recursive: true })
      await writeFile(
        path.join(srcDir, 'leaky.ts'),
        'export const p = "/Users/alice/workspace/secret"\n',
      )
      await writeFile(
        path.join(srcDir, 'bloated.ts'),
        `${Array.from({ length: 12 }, (_, i) => `export const v${i} = ${i}`).join('\n')}\n`,
      )
      await writeFile(
        path.join(srcDir, 'allowed.test.ts'),
        'export const fixture = "/Users/example/project/index.vue"\n'.repeat(20),
      )

      const violations = await collectArchitectureInvariantViolations(root, { maxSourceLines: 10 })
      expect(violations).toEqual([
        expect.objectContaining({
          rule: 'core-file-line-budget',
          file: 'packages/weapp-vite/src/runtime/bloated.ts',
        }),
        expect.objectContaining({
          rule: 'no-machine-specific-paths',
          file: 'packages/weapp-vite/src/runtime/leaky.ts',
        }),
      ])
    })
  })

  it('enforces per-file legacy ratchet baselines while blocking regressions above them', async () => {
    await withTempRepo(async (root) => {
      const srcDir = path.join(root, 'packages/weapp-vite/src/runtime')
      await mkdir(srcDir, { recursive: true })
      await writeFile(
        path.join(srcDir, 'legacyOk.ts'),
        `${Array.from({ length: 14 }, (_, i) => `export const ok${i} = ${i}`).join('\n')}\n`,
      )
      await writeFile(
        path.join(srcDir, 'legacyRegressed.ts'),
        `${Array.from({ length: 16 }, (_, i) => `export const bad${i} = ${i}`).join('\n')}\n`,
      )

      const violations = await collectArchitectureInvariantViolations(root, {
        maxSourceLines: 10,
        legacyFileLineBudgets: {
          'packages/weapp-vite/src/runtime/legacyOk.ts': 15,
          'packages/weapp-vite/src/runtime/legacyRegressed.ts': 15,
        },
      })
      expect(violations).toEqual([
        expect.objectContaining({
          rule: 'core-file-line-budget',
          file: 'packages/weapp-vite/src/runtime/legacyRegressed.ts',
        }),
      ])
    })
  })

  it('fails closed when native manifest or TLA registry files are missing alongside tests/models', async () => {
    await withTempRepo(async (root) => {
      await mkdir(path.join(root, 'packages/ast-native/test'), { recursive: true })
      await mkdir(path.join(root, 'scripts/tla'), { recursive: true })
      await writeFile(path.join(root, 'packages/ast-native/test/orphan.test.ts'), 'export {}\n')
      await writeFile(path.join(root, 'scripts/tla/reviewed.json'), JSON.stringify({}))

      const violations = await collectArchitectureInvariantViolations(root)
      expect(violations).toEqual(expect.arrayContaining([
        expect.objectContaining({
          rule: 'native-manifest-coverage',
          file: 'packages/ast-native/correctness.manifest.json',
        }),
        expect.objectContaining({
          rule: 'tla-model-registration',
          file: 'scripts/tla/semantics.json',
        }),
      ]))
    })
  })
})
