import type { CompilerContext } from '../../context'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { injectReactEntryRegistration, resolveReactEntryType } from './entry'

const root = path.resolve('/project/src')
const page = path.join(root, 'pages/home/index.tsx')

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
    ['named exports only', 'export function Home() { return null }', undefined],
    ['type-only default export', 'interface Props {}\nexport type { Props as default }', undefined],
    ['local binding named Page', 'import { Page } from \'./layout\'\nPage()\nexport default function Home() { return null }', 'page'],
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
    ['anonymous function', 'export default () => null', [
      'const __weappViteReactEntry = () => null;',
      runtimeImport,
      'export default __weappViteReactEntry',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
    ['wrapped component', 'export default memo(Home)', [
      'const __weappViteReactEntry = memo(Home);',
      runtimeImport,
      'export default __weappViteReactEntry',
      '__weappViteRegisterReactEntry(__weappViteReactEntry, { renderMode: \'tree\' })',
    ]],
  ])('registers the default export: %s', (_name, source, expected) => {
    const output = injectReactEntryRegistration(source, { renderMode: 'tree', type: 'page' })
    expect(output.replaceAll(';;', ';').trim().split('\n')).toEqual(expected)
  })
})
