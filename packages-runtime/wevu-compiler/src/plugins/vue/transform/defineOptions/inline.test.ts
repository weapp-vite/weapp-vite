import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'pathe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../../../utils/babel'
import * as fs from '../../../../utils/fs'
import { inlineScriptSetupDefineOptionsArgs } from './inline'

const bundleRequireMock = vi.hoisted(() => vi.fn(async (...args: any[]) => {
  const actual = await vi.importActual<typeof import('rolldown-require')>('rolldown-require')
  return await actual.bundleRequire(...args as Parameters<typeof actual.bundleRequire>)
}))

vi.mock('rolldown-require', async (importOriginal) => {
  const actual = await importOriginal<typeof import('rolldown-require')>()
  return {
    ...actual,
    bundleRequire: bundleRequireMock,
  }
})

async function withTempProject<T>(run: (projectDir: string) => Promise<T>) {
  const projectDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wevu-define-options-'))
  try {
    return await run(projectDir)
  }
  finally {
    await rm(projectDir, { recursive: true, force: true })
  }
}

describe('inlineScriptSetupDefineOptionsArgs', { timeout: 180_000 }, () => {
  beforeEach(() => {
    bundleRequireMock.mockClear()
  })

  it('returns original content when defineOptions does not exist', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `const value = 1`

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')
      expect(result.code).toBe(source)
      expect(result.dependencies).toEqual([])
    })
  })

  it('inlines static object defineOptions without bundle evaluation', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'static.ts')
      const source = `
defineOptions({
  name: 'StaticCard',
  options: {
    virtualHost: true,
  },
  values: ['a', -1, null],
})
      `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('name: "StaticCard"')
      expect(result.code).toContain('virtualHost: true')
      expect(result.code).toContain('values: ["a", -1, null]')
      expect(result.dependencies).toEqual([])
      expect(bundleRequireMock).not.toHaveBeenCalled()
    })
  })

  it('rebuilds maps and dependencies for each SFC sharing a static setup', async () => {
    const code = 'defineOptions({ name: \'SharedCard\' })'
    const parse = vi.fn((text: string) => babelParse(text, BABEL_TS_MODULE_PARSER_OPTIONS))
    const compile = (prefix: string, sourceFile: string) => inlineScriptSetupDefineOptionsArgs(code, sourceFile, 'ts', {
      offset: prefix.length,
      source: prefix + code,
      sourceFile,
    }, parse)
    const first = await compile('<script setup>', 'First.vue')
    first.dependencies.push('mutated')
    const second = await compile('<template>😀</template>\n<script setup>', 'Second.vue')
    expect(parse).toHaveBeenCalledTimes(1)
    expect(second.code).toBe(first.code)
    expect(second.dependencies).toEqual([])
    expect(second.map?.sources).toEqual(['Second.vue'])
    expect(second.map?.sourcesContent).toEqual([`<template>😀</template>\n<script setup>${code}`])
    expect(first.map?.mappings).not.toEqual(second.map?.mappings)
  })

  it('evaluates dynamic options again when only the imported value changes', async () => {
    await withTempProject(async (projectDir) => {
      const file = path.join(projectDir, 'value.ts')
      const source = 'import { name } from \'./value\'\ndefineOptions({ name })'
      for (const value of ['First', 'Other']) {
        await fs.writeFile(file, `export const name = '${value}'\n`, 'utf8')
        const result = await inlineScriptSetupDefineOptionsArgs(source, path.join(projectDir, 'index.ts'), 'ts')
        expect(result.code).toContain(`name: "${value}"`)
        expect(result.dependencies.some(dep => dep.includes('value'))).toBe(true)
      }
      expect(bundleRequireMock).toHaveBeenCalledTimes(2)
    })
  })

  it('inlines defineOptions value resolved from local/imported symbols', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const sharedFile = path.join(projectDir, 'shared.ts')

      await fs.writeFile(sharedFile, `export const shared = { prefix: 'demo', options: { virtualHost: true } }\n`, 'utf8')

      const source = `
import { shared } from './shared'
const suffix = 'card'
defineOptions(() => ({
  name: shared.prefix + '-' + suffix,
  options: shared.options,
  enabled: true,
}))
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('defineOptions({')
      expect(result.code).toContain('name: "demo-card"')
      expect(result.code).toContain('virtualHost: true')
      expect(result.dependencies.some(dep => dep.includes('shared'))).toBe(true)
      expect(bundleRequireMock).toHaveBeenCalled()
    })
  })

  it('throws when defineOptions argument count is invalid', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `defineOptions()`

      await expect(
        inlineScriptSetupDefineOptionsArgs(source, filename, 'ts'),
      ).rejects.toThrow('必须且只能传 1 个参数')
    })
  })

  it('throws when resolved defineOptions value is not an object', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `defineOptions(() => 1)`

      await expect(
        inlineScriptSetupDefineOptionsArgs(source, filename, 'ts'),
      ).rejects.toThrow('最终必须解析为对象')
    })
  })

  it('serializes concise object methods in defineOptions result', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `
defineOptions(() => ({
  data() {
    return { count: 1 }
  },
  onLoad() {
    return this.data.count
  },
  methods: {
    onTap() {
      return 1
    },
  },
}))
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('data: (function data()')
      expect(result.code).toContain('onLoad: (function onLoad()')
      expect(result.code).toContain('onTap: (function onTap()')
      expect(() => babelParse(result.code, BABEL_TS_MODULE_PARSER_OPTIONS)).not.toThrow()
    })
  })

  it('does not require imports referenced only inside defineOptions methods', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `
import MissingToast from 'missing-module'

defineOptions(() => ({
  data() {
    return { count: 1 }
  },
  onLoad() {
    MissingToast.show?.()
  },
}))
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')
      expect(result.code).toContain('defineOptions({')
      expect(result.dependencies.some(dep => dep.includes('missing-module'))).toBe(false)
    })
  })

  it('supports serializing built-in native constructor values', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `
defineOptions(() => ({
  properties: {
    title: { type: String },
    count: { type: Number },
    enabled: { type: Boolean },
    list: { type: Array },
    payload: { type: Object },
    onTap: { type: Function },
  },
}))
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('type: String')
      expect(result.code).toContain('type: Number')
      expect(result.code).toContain('type: Boolean')
      expect(result.code).toContain('type: Array')
      expect(result.code).toContain('type: Object')
      expect(result.code).toContain('type: Function')
      expect(() => babelParse(result.code, BABEL_TS_MODULE_PARSER_OPTIONS)).not.toThrow()
    })
  })

  it('inlines captured local constants referenced inside defineOptions methods', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const source = `
const amountInputRe = /\\d+(\\.\\d*)?/
const amountLabel = 'refund'

defineOptions(() => ({
  methods: {
    onInput(value: string) {
      const matched = value.match(amountInputRe)
      return matched ? amountLabel : ''
    },
  },
}))
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('value.match(/\\d+(\\.\\d*)?/)')
      expect(result.code).toContain('? "refund" : ""')
      expect(result.code).toContain('defineOptions({ methods:')
    })
  })

  it('falls back to raw defineOptions when imported behavior depends on runtime Behavior()', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const behaviorFile = path.join(projectDir, 'behavior.ts')
      const source = `
import FooBehavior from './behavior'

defineOptions({
  behaviors: [FooBehavior],
})
    `.trim()

      await fs.writeFile(
        behaviorFile,
        `export default Behavior({ methods: { ping() { return 'ok' } } })\n`,
        'utf8',
      )

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toBe(source)
      expect(result.code).toContain('behaviors: [FooBehavior]')
      expect(result.dependencies).toEqual([])
    })
  })

  it('keeps the first-party i18n behavior identifier for runtime replacement', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'index.ts')
      const behaviorFile = path.join(projectDir, 'i18n.ts')
      const source = `
import { I18n } from './i18n'

defineOptions({
  behaviors: [I18n],
})
    `.trim()

      await fs.writeFile(
        behaviorFile,
        `export const I18n = { __WEAPP_VITE_I18N__: true }\n`,
        'utf8',
      )

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('behaviors: [I18n]')
      expect(result.code).not.toContain('behaviors: [{}]')
    })
  })

  it('ignores type-only imports when collecting defineOptions scope values', async () => {
    await withTempProject(async (projectDir) => {
      const filename = path.join(projectDir, 'app.ts')
      const typesFile = path.join(projectDir, 'types.ts')

      await fs.writeFile(typesFile, 'export interface AppGlobalData { title: string }\n', 'utf8')

      const source = `
import type { AppGlobalData } from './types'

const globalData: AppGlobalData = {
  title: 'demo',
}

defineOptions({
  globalData,
})
    `.trim()

      const result = await inlineScriptSetupDefineOptionsArgs(source, filename, 'ts')

      expect(result.code).toContain('globalData: { title: "demo" }')
      expect(result.code).toContain(`import type { AppGlobalData } from './types'`)
    })
  })
})
