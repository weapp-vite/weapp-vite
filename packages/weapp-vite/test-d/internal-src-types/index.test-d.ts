import type { PackageJson } from 'pkg-types'
import type { RequestGlobalBindingTarget, WeappInjectRequestGlobalsTarget } from '.'
import process from 'node:process'
import { expectAssignable, expectError, expectType } from 'tsd'
import { createRequestGlobalsPassiveBindingsCode, loadViteConfigFile, resolveInjectRequestGlobalsOptions, resolvePersistentCacheBaseDir, resolveRequestGlobalsBindingTargets, resolveTypedRouterOutputPath } from '.'

const packageJson: PackageJson = {
  dependencies: {
    axios: '^1.0.0',
  },
}
const injectOptions = resolveInjectRequestGlobalsOptions(true, packageJson)
if (injectOptions) {
  expectType<string>(createRequestGlobalsPassiveBindingsCode(injectOptions.targets))
  expectAssignable<RequestGlobalBindingTarget[]>(resolveRequestGlobalsBindingTargets(injectOptions.targets))
  expectAssignable<RequestGlobalBindingTarget>('File')
  expectAssignable<WeappInjectRequestGlobalsTarget[]>(injectOptions.targets)
}

const loadConfigLike = {
  cwd: '/repo',
  configFilePath: '/repo/vite.config.ts',
}
expectType<string>(resolveTypedRouterOutputPath(loadConfigLike))
expectType<string | undefined>(resolvePersistentCacheBaseDir(loadConfigLike))

const viteConfigLoad = loadViteConfigFile(
  { command: 'serve', mode: 'development' },
  undefined,
  process.cwd(),
  undefined,
  undefined,
  'runner',
)
expectType<Promise<unknown>>(viteConfigLoad)
expectError(loadViteConfigFile(
  { command: 'serve', mode: 'development' },
  undefined,
  process.cwd(),
  undefined,
  undefined,
  'invalid',
))
