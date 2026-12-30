import { expect, it } from 'vitest'
import repoctlConfig from '../../repoctl.config'
import { createGitFixture } from '../changesetFrontmatter/test/fixture'
import { assertStableReleaseInputs } from './stableInputs'

function fixture(cleanup: (callback: () => void) => void) {
  const repo = createGitFixture()
  cleanup(repo.cleanup)
  const { git, root, write } = repo
  const commit = () => {
    git(['add', '.'])
    git(['commit', '--quiet', '-m', 'fixture'])
    return git(['rev-parse', 'HEAD']).trim()
  }
  const manifest = { name: '@scope/known', version: '1.0.0', dependencies: { library: 'catalog:' } }
  const workspace = (version: string) => write('pnpm-workspace.yaml', `packages: [packages/*]\ncatalog: { library: "${version}" }\n`)
  workspace('1.0.0')
  write('packages/known/package.json', JSON.stringify(manifest))
  write('packages/known/src/index.ts', 'export const value = 1\n')
  write('packages/private/package.json', '{"private":true,"name":"private"}')
  write('packages/tool/package.json', '{"name":"tool","version":"1.0.0"}')
  const site = repoctlConfig.commands.docs.sites.website
  const website = { ...site, packages: ['tool'], releaseInputs: { tool: site.releaseInputs['create-weapp-vite'] } }
  write('repoctl.config.ts', `export default ${JSON.stringify({ commands: { docs: { sites: { website } } } })}`)
  commit()
  git(['tag', '-a', '@scope/known@1.0.0', '-m', 'stable'])
  git(['tag', 'tool@1.0.0'])
  return { git, write, commit, manifest, workspace, root, check: () => assertStableReleaseInputs(root, { mode: 'publish' }) }
}

it('finds removed production inputs across a later unrelated release, including renames into tests', async ({ onTestFinished }) => {
  const { check, commit, git, write } = fixture(onTestFinished)
  git(['mv', 'packages/known/src/index.ts', 'packages/known/src/index.test.ts'])
  commit()
  write('packages/tool/package.json', '{"name":"tool","version":"1.0.1"}')
  commit()
  git(['tag', 'tool@1.0.1'])
  await expect(check()).rejects.toThrow('Unpublished inputs for @scope/known@1.0.0: packages/known/src/index.ts')
})

it('ignores private packages, tests, docs and dev-only manifest edits but checks catalog and custom inputs', async ({ onTestFinished }) => {
  const { check, commit, manifest, workspace, write } = fixture(onTestFinished)
  write('packages/known/package.json', JSON.stringify({ ...manifest, devDependencies: { lint: '2.0.0' } }))
  write('packages/known/README.md', 'Docs')
  write('packages/known/src/index.spec.ts', 'export {}')
  write('packages/private/index.ts', 'export {}')
  write('templates/demo/index.test.ts', 'export {}')
  commit()
  await expect(check()).resolves.toBeUndefined()
  write('packages/known/package.json', JSON.stringify(manifest))
  workspace('2.0.0')
  write('templates/demo/index.ts', 'export {}')
  commit()
  await expect(check()).rejects.toThrow(/@scope\/known@1\.0\.0: pnpm-workspace\.yaml \(dependencies\.library\)[\s\S]*tool@1\.0\.0: templates\/demo\/index\.ts/u)
})

it('does not grant an exemption for a missing tag or a different checkout', async ({ onTestFinished }) => {
  const { root, git, write, commit } = fixture(onTestFinished)
  const head = git(['rev-parse', 'HEAD']).trim()
  git(['tag', '-d', '@scope/known@1.0.0'])
  const check = () => assertStableReleaseInputs(root, { mode: 'prepared', head, packages: [] })
  await expect(check()).rejects.toThrow('Missing release tag or verified version bump for @scope/known@1.0.0')
  write('README.md', 'next commit')
  commit()
  await expect(check()).rejects.toThrow('frozen release checkout')
})
