import { runInNewContext } from 'node:vm'
import { WEAPP_VITE_IMPORT_META_ENV_KEY } from '@weapp-core/constants'
import { transformSync } from 'rolldown/utils'
import { describe, expect, it } from 'vitest'
import { createCachedImportMetaEnvExpression, createImportMetaDefineRegistry, createNativeImportMetaEnvDefines, createStaticImportMetaReplacementMap, createStaticImportMetaValues, getImportMetaEnvMemberDefine, hasImportMetaEnvMemberDefines, resolveImportMetaEnvExpression, resolveImportMetaEnvMemberValues } from '../../../../utils/importMeta'
import { replaceImportMetaAccess, replaceImportMetaAccessInSfc } from './importMeta'

function createCachedEnvLinePattern(prefix: string) {
  return new RegExp(
    `${prefix}.*globalThis\\["${WEAPP_VITE_IMPORT_META_ENV_KEY}"\\].*JSON\\.parse\\(`,
  )
}

describe('importMeta transform helpers', () => {
  it('delegates env expressions to native defines while preserving shared objects and member overrides', () => {
    const registry = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
        'import.meta.env.FLAG': '42',
        'import.meta.env.EXPRESSION': '40 + 2',
      },
    })
    const source = 'globalThis.result = [import.meta.env.FLAG, import.meta.env.EXPRESSION, import.meta.env?.MODE, import.meta.env, import.meta.env, import.meta.env[globalThis.key], "import.meta.env.FLAG"]'
    const compatibilityCode = replaceImportMetaAccess(source, {
      importMetaDefineRegistry: registry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    })
    expect(compatibilityCode).toContain('import.meta.env.EXPRESSION')
    const transformed = transformSync('index.js', compatibilityCode, {
      define: createNativeImportMetaEnvDefines(registry.explicitDefineEntries, registry.baseEnv),
    })
    expect(transformed.errors).toEqual([])
    const context = { key: 'MODE', result: [] as any[] }
    runInNewContext(transformed.code, context)
    expect(context.result.slice(0, 3)).toEqual([42, 42, 'production'])
    expect(context.result[3]).toBe(context.result[4])
    expect(context.result[3]).toEqual({ MODE: 'production' })
    expect(context.result.slice(5)).toEqual(['production', 'import.meta.env.FLAG'])
    expect(replaceImportMetaAccess('globalThis.flag = import.meta.env["FLAG"]', {
      importMetaDefineRegistry: registry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    })).toBe('globalThis.flag = 42')

    const bracketSource = 'globalThis.values = [import.meta.env["EXPRESSION"], import.meta.env?.["EXPRESSION"], import.meta.env[`EXPRESSION`], import.meta["env"]["EXPRESSION"], import.meta.env["EXPRESSION"] * 2]'
    const bracketCode = replaceImportMetaAccess(bracketSource, {
      importMetaDefineRegistry: registry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    })
    expect(bracketCode).not.toContain('import.meta')
    expect(bracketCode).toContain('(40 + 2)')
    const bracketTransformed = transformSync('index.js', bracketCode, {
      define: createNativeImportMetaEnvDefines(registry.explicitDefineEntries, registry.baseEnv),
    })
    expect(bracketTransformed.errors).toEqual([])
    const bracketContext = { values: [] as any[] }
    runInNewContext(bracketTransformed.code, bracketContext)
    expect(bracketContext.values).toEqual([42, 42, 42, 42, 84])
  })

  it('leaves native-handled import.meta members and dynamic env access without an AST pass', () => {
    const registry = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
        'import.meta.env.FLAG': '42',
      },
    })
    const options = {
      importMetaDefineRegistry: registry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    }
    for (const source of [
      'import.meta.hot?.accept()',
      'const resolved = import.meta.resolve("dep")',
      'const value = import.meta.env[globalThis.key]',
    ]) {
      expect(replaceImportMetaAccess(source, options)).toBe(source)
    }

    const plainRegistry = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
      },
    })
    const computedSource = 'globalThis.value = import.meta.env["MODE"]'
    expect(replaceImportMetaAccess(computedSource, {
      importMetaDefineRegistry: plainRegistry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    })).toBe(computedSource)
    const transformed = transformSync('index.js', computedSource, {
      define: createNativeImportMetaEnvDefines(plainRegistry.explicitDefineEntries, plainRegistry.baseEnv),
    })
    expect(transformed.errors).toEqual([])
    const context = { value: undefined as unknown }
    runInNewContext(transformed.code, context)
    expect(context.value).toBe('production')

    expect(replaceImportMetaAccess('const url = import.meta["url"]', options)).toContain('"/pages/index.js"')

    const commentedPath = replaceImportMetaAccess('const url = import.meta./* path */url', options)
    expect(commentedPath).toContain('"/pages/index.js"')
    expect(commentedPath).not.toContain('import.meta')

    const parenthesizedEnv = replaceImportMetaAccess('const mode = (import.meta.env).MODE', {
      ...options,
      nativeEnv: false,
    })
    expect(parenthesizedEnv).toBe('const mode = "production"')

    const parenthesizedCustom = replaceImportMetaAccess('const x = (import.meta).customProp', {
      ...options,
      nativeEnv: false,
    })
    expect(parenthesizedCustom).toBe('const x = (import.meta).customProp')
  })

  it('prefers explicit import.meta.env member defines without mutating bare import.meta.env object', () => {
    const code = replaceImportMetaAccess(
      'export const envObject = import.meta.env; export const flag = import.meta.env.ISSUE_484_FLAG',
      {
        importMetaDefineRegistry: createImportMetaDefineRegistry({
          defineEntries: {
            'import.meta.env': '{"MODE":"production"}',
            'import.meta.env.ISSUE_484_FLAG': '123456',
          },
        }),
        extension: 'js',
        relativePath: 'pages/import-meta/index.js',
      },
    )

    expect(code).toMatch(createCachedEnvLinePattern('export const envObject = '))
    expect(code).toContain('flag = 123456')
    expect(code).not.toContain('ISSUE_484_FLAG')
    expect(code).not.toContain('import.meta.env')
  })

  it('exposes env define helpers for missing, member-only and raw-expression inputs', () => {
    expect(hasImportMetaEnvMemberDefines()).toBe(false)
    expect(hasImportMetaEnvMemberDefines({})).toBe(false)
    expect(hasImportMetaEnvMemberDefines({ 'import.meta.env': '{}' })).toBe(false)
    expect(hasImportMetaEnvMemberDefines({ 'import.meta.env.FLAG': '1' })).toBe(true)

    expect(getImportMetaEnvMemberDefine(undefined, 'FLAG')).toEqual({ defined: false, value: undefined })
    expect(getImportMetaEnvMemberDefine({}, 'FLAG')).toEqual({ defined: false, value: undefined })
    expect(getImportMetaEnvMemberDefine({ 'import.meta.env.FLAG': '40 + 2' }, 'FLAG')).toEqual({ defined: true, value: '40 + 2' })

    expect(createCachedImportMetaEnvExpression('JSON.parse("{}")', { MODE: 'x' })).toContain('JSON.parse(')
    expect(createCachedImportMetaEnvExpression('rawExpression', {})).toContain('=rawExpression)')

    const memberOnly = createNativeImportMetaEnvDefines({ 'import.meta.env.FLAG': '1' }, { PLATFORM: 'weapp' })
    expect(memberOnly['import.meta.env.FLAG']).toBe('1')
    expect(memberOnly['import.meta.env.PLATFORM']).toBe('"weapp"')
    const memberContext = { env: undefined as any }
    runInNewContext(`env = ${memberOnly['import.meta.env']}`, memberContext)
    expect(memberContext.env).toEqual({ PLATFORM: 'weapp' })

    const jsonParseEnv = createNativeImportMetaEnvDefines({
      'import.meta.env': `JSON.parse(${JSON.stringify(JSON.stringify({ MODE: 'custom' }))})`,
    }, { PLATFORM: 'weapp' })
    const jsonParseCode = jsonParseEnv['import.meta.env'] as string
    const context = { env: undefined as any }
    runInNewContext(`env = ${jsonParseCode}`, context)
    expect(context.env).toEqual({ PLATFORM: 'weapp', MODE: 'custom' })

    const memberOnlyRegistry = createImportMetaDefineRegistry({ defineEntries: { 'import.meta.env.FLAG': '1' } })
    expect(memberOnlyRegistry.envObject).toEqual({})
    expect(memberOnlyRegistry.envMemberAccess.FLAG).toBe(1)
  })

  it('resolves computed, optional and missing env members without regressing native skips', () => {
    const registry = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
      },
    })
    const options = {
      importMetaDefineRegistry: registry,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    }

    const urlAndOptional = replaceImportMetaAccess('export const u = import.meta.url; export const m = import.meta.env?.MODE; export const e = import.meta?.env; export const n = import.meta.url?.length', options)
    expect(urlAndOptional).toContain('"/pages/index.js"')
    expect(urlAndOptional).toContain('import.meta.env?.MODE')
    expect(urlAndOptional).toContain('import.meta?.env')
    expect(urlAndOptional).toContain('?.length')

    const typed = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
        'import.meta.env.NUM': 42,
        'import.meta.env.EMPTY': '',
      },
    })
    const typedCode = replaceImportMetaAccess('r = [import.meta.env["NUM"], import.meta.env["EMPTY"]]', {
      ...options,
      importMetaDefineRegistry: typed,
    })
    expect(typedCode).toContain('42')
    expect(typedCode).toContain('undefined')

    const compatUnknown = replaceImportMetaAccess('r = import.meta.env.MISSING * 1', {
      ...options,
      nativeEnv: false,
    })
    expect(compatUnknown).toContain('undefined * 1')

    const dynamic = replaceImportMetaAccess('r = import.meta.env[key]', {
      ...options,
      nativeEnv: false,
    })
    expect(dynamic).toContain('[key]')
    expect(dynamic).toContain(`globalThis["${WEAPP_VITE_IMPORT_META_ENV_KEY}"]`)

    const sfc = '<script setup>const mode = import.meta.env.MODE</script>'
    expect(replaceImportMetaAccessInSfc(sfc, options)).toBe(sfc)
  })

  it('materializes static env helpers for dotted, bare and registry-less inputs', () => {
    expect(resolveImportMetaEnvMemberValues()).toEqual({})
    expect(resolveImportMetaEnvExpression({ 'import.meta.env': '{"MODE":"x"}' })).toBe('{"MODE":"x"}')
    expect(resolveImportMetaEnvExpression({ 'import.meta.env': '   ' }, { MODE: 'production' })).toBe('{"MODE":"production"}')

    const plain = createStaticImportMetaValues({ relativePath: 'pages/index', extension: 'js' })
    expect(plain.url).toBe('/pages/index.js')
    expect(plain.env).toEqual({})
    expect(plain.envAccess).toEqual({})

    const dotted = createStaticImportMetaValues({ relativePath: 'pages/index.ts', extension: '.ts' })
    expect(dotted.url).toBe('/pages/index.ts')

    const bare = createStaticImportMetaValues({ relativePath: 'index', extension: '' })
    expect(bare.url).toBe('/index')
    expect(bare.dirname).toBe('/')

    const replacement = createStaticImportMetaReplacementMap({ relativePath: 'index.ts', extension: 'ts' })
    expect(replacement['import.meta']).toContain('"env":{}')

    const objectJsonEnv = createNativeImportMetaEnvDefines({ 'import.meta.env': 'JSON.parse({"MODE":"x"})' })
    expect(objectJsonEnv['import.meta.env']).toContain('JSON.parse(')

    const runtimeEnv = createNativeImportMetaEnvDefines({ 'import.meta.env': 'globalThis.runtimeEnv' }, { PLATFORM: 'weapp' })
    expect(runtimeEnv['import.meta.env']).toContain('globalThis.runtimeEnv')
    expect(runtimeEnv['import.meta.env.PLATFORM']).toBe('"weapp"')
    const runtimeContext = { runtimeEnv: { MODE: 'runtime' }, env: undefined as any }
    runInNewContext(`env = ${runtimeEnv['import.meta.env']}`, runtimeContext)
    expect(runtimeContext.env).toBe(runtimeContext.runtimeEnv)

    const typed = createImportMetaDefineRegistry({
      defineEntries: {
        'import.meta.env': '{"MODE":"production"}',
        'import.meta.env.BOOL': true,
        'import.meta.env.ARR': [1],
        'import.meta.env.OBJ': { a: 1 },
        'import.meta.env.FN': () => 'ignored',
      },
    })
    const typedCode = replaceImportMetaAccess('r = [import.meta.env["BOOL"], import.meta.env["ARR"], import.meta.env["OBJ"], import.meta.env["FN"]]', {
      importMetaDefineRegistry: typed,
      nativeEnv: true,
      extension: 'js',
      relativePath: 'pages/index.js',
    })
    expect(typedCode).toContain('true')
    expect(typedCode).toContain('[1]')
    expect(typedCode).toContain('{"a":1}')
    expect(typedCode).toContain('undefined')
  })

  it('covers optional member replacements and SFC fallbacks', () => {
    const registry = createImportMetaDefineRegistry({ baseEnv: { MODE: 'production' } })
    const sharedOptions = {
      importMetaDefineRegistry: registry,
      extension: 'js',
      relativePath: 'pages/index.js',
    }

    const optional = replaceImportMetaAccess('r = [import.meta?.env, import.meta?.url, import.meta?.filename, import.meta?.dirname]', {
      ...sharedOptions,
      nativeEnv: false,
    })
    expect(optional).toContain('"/pages/index.js"')
    expect(optional).toContain('"/pages"')
    expect(optional).toContain(`globalThis["${WEAPP_VITE_IMPORT_META_ENV_KEY}"]`)

    const stringOnly = 'export const s = "import.meta.url"'
    expect(replaceImportMetaAccess(stringOnly, { ...sharedOptions, nativeEnv: true })).toBe(stringOnly)

    const runtimeRegistry = createImportMetaDefineRegistry({
      baseEnv: { PLATFORM: 'weapp' },
      defineEntries: { 'import.meta.env': 'globalThis.runtimeEnv' },
    })
    const runtimeCode = replaceImportMetaAccess('r = import.meta.env', {
      importMetaDefineRegistry: runtimeRegistry,
      nativeEnv: false,
      extension: 'js',
      relativePath: 'pages/index.js',
    })
    expect(runtimeCode).toContain('globalThis.runtimeEnv')
    const runtimeContext = { runtimeEnv: { MODE: 'runtime' }, r: undefined as any }
    runInNewContext(runtimeCode, runtimeContext)
    expect(runtimeContext.r).toBe(runtimeContext.runtimeEnv)

    const newTarget = 'export const u = import.meta.url; export function f() { return new.target }'
    const newTargetCode = replaceImportMetaAccess(newTarget, { ...sharedOptions, nativeEnv: false })
    expect(newTargetCode).toContain('"/pages/index.js"')
    expect(newTargetCode).toContain('new.target')

    const malformedSfc = '<script>const u = import.meta.url</script'
    expect(replaceImportMetaAccessInSfc(malformedSfc, sharedOptions)).toBe(malformedSfc)

    const templateOnly = '<template>import.meta.url</template>'
    expect(replaceImportMetaAccessInSfc(templateOnly, sharedOptions)).toBe(templateOnly)

    const unchangedScript = '<template>import.meta.url</template><script setup>const a = 1</script>'
    expect(replaceImportMetaAccessInSfc(unchangedScript, sharedOptions)).toBe(unchangedScript)
  })

  it('handles TS angle-bracket type assertions and TSX elements without silent Oxc parse drops', () => {
    const tsCast = replaceImportMetaAccess('const u = <string>import.meta.url', {
      extension: 'ts',
      relativePath: 'pages/index.ts',
    })
    expect(tsCast).toBe('const u = <string>"/pages/index.ts"')

    const tsxNode = replaceImportMetaAccess('export const el = () => <view>{import.meta.url}</view>', {
      extension: 'tsx',
      relativePath: 'pages/index.tsx',
    })
    expect(tsxNode).toBe('export const el = () => <view>{"/pages/index.tsx"}</view>')
  })
})
