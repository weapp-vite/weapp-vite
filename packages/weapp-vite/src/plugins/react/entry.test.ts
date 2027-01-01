import type { CompilerContext } from '../../context'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { injectReactEntryRegistration, resolveReactEntryType } from './entry'

const root = path.resolve('/project/src')
const page = path.join(root, 'pages/home/index.tsx')

afterEach(() => {
  vi.unstubAllGlobals()
})

function createContext() {
  return {
    configService: { relativeAbsoluteSrcRoot: (id: string) => path.relative(root, id) },
    runtimeState: {
      build: {
        hmr: {
          entriesMap: new Map([
            ['app', { path: path.join(root, 'app.tsx'), type: 'app' }],
            ['pages/home/index', { path: page, type: 'page' }],
            ['pages/native/index', { path: path.join(root, 'pages/native/index.ts'), type: 'page' }],
            ['components/card/index', { path: path.join(root, 'components/card/index.tsx'), type: 'component' }],
          ]),
        },
      },
    },
  } as unknown as CompilerContext
}

describe('resolveReactEntryType', () => {
  const component = 'export default function Home() { return null }'

  it.each([
    ['app.tsx', 'app'],
    ['pages/home/index.tsx', 'page'],
    ['pages/home/index.tsx?used', 'page'],
    ['pages/home/panel.tsx', undefined],
    ['pages/native/index.tsx', undefined],
    ['components/card/index.tsx', undefined],
  ])('registers only App and page entry sources: %s', (file, expected) => {
    expect(resolveReactEntryType(createContext(), component, path.join(root, file))).toBe(expected)
  })

  it.each([
    ['handwritten Page()', `${component}\nPage({})`, undefined],
    ['handwritten Component()', `${component}\nComponent({})`, undefined],
    ['default-exported Page()', 'export default Page({})', undefined],
    ['Page() result in a variable', `const registered = Page({})\n${component}`, undefined],
    ['conditional Page()', `if (__DEV__) { Page({}) }\n${component}`, undefined],
    ['Page() behind a type assertion', `(Page as any)({})\n${component}`, undefined],
    ['optional Page() call', `Page?.({})\n${component}`, undefined],
    ['Page() behind an ambient declaration', `declare const Page: (options: object) => void\nPage({})\n${component}`, undefined],
    ['Page() behind a type-only import', `import type { Page } from './types'\nPage({})\n${component}`, undefined],
    ['Page() behind an inline type import', `import { type Page } from './types'\nPage({})\n${component}`, undefined],
    ['named exports only', 'export function Home() { return null }', undefined],
    ['type-only default export', 'interface Props {}\nexport type { Props as default }', undefined],
    ['local binding named Page', 'import { Page } from \'./layout\'\nPage()\nexport default function Home() { return null }', 'page'],
    ['local binding used in an initializer', `import { Page } from './layout'\nconst page = Page({})\n${component}`, 'page'],
    ['local function named Page', `function Page() {}\nPage()\n${component}`, 'page'],
    ['block-scoped binding named Page', `{ const Page = () => {}; Page() }\n${component}`, 'page'],
    ['Page() inside a function body', `export const register = () => Page({})\nfunction later() { Page({}) }\n${component}`, 'page'],
  ])('respects existing registration and exports: %s', (_name, source, expected) => {
    expect(resolveReactEntryType(createContext(), source, page)).toBe(expected)
  })
})

describe('injectReactEntryRegistration', () => {
  const runtimeImport = 'import { registerReactPage as __weappViteRegisterReactEntry } from \'@weapp-vite/react\''

  it.each([
    ['named function', 'export default function Home() {}', [
      'export default function Home() {}',
      runtimeImport,
      '__weappViteRegisterReactEntry(Home, { renderMode: \'tree\' })',
    ]],
    ['aliased export', 'const Home = () => null\nexport { Home as default }', [
      'const Home = () => null',
      'export { Home as default }',
      runtimeImport,
      '__weappViteRegisterReactEntry(Home, { renderMode: \'tree\' })',
    ]],
    ['re-export', 'export { Home as default } from \'./home\'', [
      'export { Home as default } from \'./home\'',
      runtimeImport,
      'import { Home as __weappViteReactEntry } from "./home"',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
    ['string-named re-export', 'export { "home-page" as default } from \'./home\'', [
      'export { "home-page" as default } from \'./home\'',
      runtimeImport,
      'import { "home-page" as __weappViteReactEntry } from "./home"',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
    ['overloaded function', 'export default function Home(): null\nexport default function Home() { return null }', [
      'export default function Home(): null',
      'export default function Home() { return null }',
      runtimeImport,
      '__weappViteRegisterReactEntry(Home, { renderMode: \'tree\' })',
    ]],
    ['anonymous function', 'export default () => null', [
      'const __weappViteReactEntry = (() => null);',
      runtimeImport,
      'export default __weappViteReactEntry',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
    ['wrapped component', 'export default memo(Home)', [
      'const __weappViteReactEntry = (memo(Home));',
      runtimeImport,
      'export default __weappViteReactEntry',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
  ])('registers the default export: %s', (_name, source, expected) => {
    const output = injectReactEntryRegistration(source, { events: [], renderMode: 'tree', type: 'page' })
    expect(output.replaceAll(';;', ';').trim().split('\n')).toEqual(expected)
  })

  it.each([
    ['comment before default', 'export /* default */ default () => null'],
    ['comment after default', 'export default /* view */ () => null'],
    ['parenthesized expression across lines', 'export default (\n  // view\n  () => null\n)'],
    ['sequence expression', 'export default (0, () => null)'],
    ['names used by the generated code', 'const __weappViteReactEntry = () => null\nconst __weappViteRegisterReactEntry = 1\nexport default __weappViteReactEntry'],
  ])('keeps the module valid and registers the original component: %s', async (name, source) => {
    const output = injectReactEntryRegistration(`${source}\nexport const line = 1`, { events: [], renderMode: 'tree', type: 'page' })
    expect(output.split('\n').findIndex(line => line.includes('export const line'))).toBe(source.split('\n').length)
    const registered: unknown[] = []
    vi.stubGlobal('__register', (component: unknown) => registered.push(component))
    const code = output.replace(/import \{ registerReactPage as (\w+) \} from '@weapp-vite\/react'/, 'const $1 = globalThis.__register')
    // 片段使每个用例使用独立的模块缓存。
    const module = await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}#${encodeURIComponent(name)}`) as { default: () => unknown }
    expect(registered).toEqual([module.default])
    expect(module.default()).toBeNull()
  })
})
