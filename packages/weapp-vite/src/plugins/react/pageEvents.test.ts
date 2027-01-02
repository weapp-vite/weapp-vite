import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { createReactPageEventAnalyzer } from './pageEvents'

const root = '/project/src'
const page = `${root}/page.tsx`

function createResolver(modules: Record<string, string>) {
  const files = new Map(Object.entries(modules).map(([name, code]) => [path.posix.join(root, name), code]))
  return {
    loadCode: async (id: string) => files.get(id),
    async resolveId(source: string, importer: string) {
      const target = source.startsWith('.') ? path.posix.join(path.posix.dirname(importer), source) : path.posix.join(root, source)
      return ['', '.ts', '.tsx', '/index.ts'].map(suffix => target + suffix).find(id => files.has(id))
    },
  }
}

function failOnWarning(message: string) {
  throw new Error(message)
}

function analyze(source: string, modules: Record<string, string> = {}) {
  return createReactPageEventAnalyzer()(source, page, createResolver(modules), failOnWarning)
}

const share = 'import { useShareAppMessage } from \'@weapp-vite/react\'\n'
const mini = 'import * as Mini from \'@weapp-vite/react\'\n'
const library = `${share}export function ShareCard() { useShareAppMessage(() => ({})); return null }\nShareCard.displayName = 'ShareCard'\nexport function Plain() { return null }`
const panel = `${share}export function Panel() { useShareAppMessage(() => ({})); return null }\nexport default Panel`

it.each<[string, string, Record<string, string>?]>([
  ['hook called in the page', `${share}export default function Home() { useShareAppMessage(() => ({})); return null }`],
  ['aliased hook', 'import { useShareAppMessage as useShare } from \'@weapp-vite/react\'\nexport default () => { useShare(() => ({})); return null }'],
  ['runtime namespace', 'import * as Weapp from \'@weapp-vite/react\'\nexport default () => { Weapp.useShareAppMessage(() => ({})); return <Weapp.View /> }'],
  ['local child component', `${share}const Child = () => { useShareAppMessage(() => ({})); return null }\nexport default function Home() { return <Child /> }`],
  ['wrapped page and child', `${share}const Child = memo(() => { useShareAppMessage(() => ({})); return null })\nconst Home = () => <Child />\nexport default memo(forwardRef(Home))`],
  ['aliased default export', `${share}const Home = () => { useShareAppMessage(() => ({})); return null }\nexport { Home as default }`],
  ['overloaded default export', `${share}export default function Home(): null\nexport default function Home() { useShareAppMessage(() => ({})); return null }`],
  ['re-exported page', 'export { Panel as default } from \'./panel\'', { 'panel.tsx': panel }],
  ['imported component in JSX', 'import Panel from \'./panel\'\nexport default () => <Panel />', { 'panel.tsx': panel }],
  ['component passed as a value', 'import { Panel } from \'./panel\'\nconst tabs = { share: Panel }\nexport default () => createElement(tabs.share)', { 'panel.tsx': panel }],
  ['component namespace', 'import * as Panels from \'./panel\'\nexport default () => <Panels.Panel />', { 'panel.tsx': panel }],
  ['compound component', 'import { Panel } from \'./panel\'\nfunction Card() { return null }\nCard.Panel = Panel\nexport default () => <Card.Panel />', { 'panel.tsx': panel }],
  ['custom hook behind barrels', 'import { useOrderShare } from \'hooks\'\nexport default () => { useOrderShare(); return null }', {
    'hooks/index.ts': 'export * from \'./order\'',
    'hooks/order.ts': 'import { useShareAppMessage } from \'./runtime\'\nconst identity = <T>(value: T) => value\nexport const useOrderShare = () => useShareAppMessage(() => identity({}))',
    'hooks/runtime.ts': 'export { useShareAppMessage } from \'@weapp-vite/react\'',
  }],
  ['circular modules', 'import { A } from \'./a\'\nexport default () => <A />', {
    'a.tsx': 'import { B } from \'./b\'\nexport const A = () => <B />',
    'b.tsx': `import { A } from './a'\n${share}export const B = () => { useShareAppMessage(() => ({})); return <A /> }`,
  }],
])('enables the event of a reachable hook: %s', async (_name, source, modules) => {
  expect(await analyze(source, modules)).toEqual(['onShareAppMessage'])
})

it.each<[string, string, Record<string, string>?]>([
  ['imported but unused hook', `${share}export default () => null`],
  ['unused sibling export of a barrel', 'import { Title } from \'./components\'\nexport default () => <Title />', {
    'components/index.ts': 'export * from \'./title\'\nexport { Panel } from \'./panel\'',
    'components/panel.tsx': panel,
    'components/title.tsx': 'export const Title = () => null',
  }],
  ['unused component of the same module', `${share}export function Panel() { useShareAppMessage(() => ({})) }\nexport default () => null`],
  ['component used only as a type', 'import { Panel } from \'./panel\'\nimport type Other from \'./panel\'\nexport default (props: { panel: typeof Panel, other: Other }) => null', { 'panel.tsx': panel }],
  ['shadowed name', `${share}export default (props) => { const { useShareAppMessage } = props; useShareAppMessage(); return null }`],
  ['same name from another module', 'import { useShareAppMessage } from \'./hooks\'\nexport default () => { useShareAppMessage(); return null }', { 'hooks.ts': 'export const useShareAppMessage = () => {}' }],
  ['namespace destructured outside the component', `${mini}const { View } = Mini\nexport default () => <View />`],
  ['namespace destructured inside the component', `${mini}export default () => { const { View, useShareAppMessage } = Mini; return <View /> }`],
  ['namespace re-exported by a barrel', 'import { Mini } from \'./runtime\'\nexport default () => <Mini.View />', { 'runtime.ts': 'export * as Mini from \'@weapp-vite/react\'' }],
  ['sibling export with a top-level assignment', 'import { Plain } from \'./library\'\nexport default () => <Plain />', { 'library.tsx': library }],
  ['sibling export of a destructured namespace', 'import * as Library from \'./library\'\nconst { Plain } = Library\nexport default () => <Plain />', { 'library.tsx': library }],
  ['top-level assignment to an unused import', 'import { ShareCard } from \'./library\'\nShareCard.title = \'share\'\nexport default () => null', { 'library.tsx': library }],
  ['namespace destructured by an exporting module', 'import { View } from \'./ui\'\nexport default () => <View />', { 'ui.ts': `${mini}export const { View, useShareAppMessage } = Mini` }],
  ['namespace behind two barrels', 'import { Mini } from \'./barrel\'\nexport default () => <Mini.View />', { 'barrel.ts': 'export * from \'./runtime\'', 'runtime.ts': 'export * as Mini from \'@weapp-vite/react\'' }],
  ['sibling export with wrapped and conditional top-level statements', 'import { Plain } from \'./library\'\nexport default () => <Plain />', {
    'library.tsx': `${library}\nconst Wrapped = memo(ShareCard)\nif (import.meta.env.DEV) { (Wrapped as any).displayName = 'Wrapped' }\nObject.assign(ShareCard, { title: '' })\nexport { Wrapped }\nexport default ShareCard`,
  }],
])('keeps the event disabled: %s', async (_name, source, modules) => {
  expect(await analyze(source, modules)).toEqual([])
})

it.each<[string, string, string[], Record<string, string>?]>([
  ['renamed hook destructured outside the component', `${mini}const { View, usePageScroll: useScroll, useShareAppMessage } = Mini\nexport default () => { useScroll(() => {}); return <View /> }`, ['onPageScroll']],
  ['hook destructured inside the component', `${mini}export default () => { const { usePageScroll, useShareTimeline = null } = Mini; usePageScroll(() => {}); return null }`, ['onPageScroll']],
  ['hook of a namespace re-exported by a barrel', 'import { Mini } from \'./runtime\'\nexport default () => { Mini.useShareTimeline(() => ({})); return null }', ['onShareTimeline'], { 'runtime.ts': 'import * as Mini from \'@weapp-vite/react\'\nexport { Mini }' }],
  ['component with a top-level assignment', 'import { ShareCard } from \'./library\'\nexport default () => <ShareCard />', ['onShareAppMessage'], { 'library.tsx': library }],
  ['default export with a top-level assignment', `import { ShareCard } from './library'\nexport default function Home() { return null }\nHome.Card = ShareCard`, ['onShareAppMessage'], { 'library.tsx': library }],
  ['compound component assembled from imports', 'import { Card } from \'./card\'\nimport { ShareCard } from \'./library\'\nCard.Share = ShareCard\nexport default () => <Card.Share />', ['onShareAppMessage'], { 'card.tsx': 'export function Card() { return null }', 'library.tsx': library }],
  ['hook destructured from a re-exported namespace', 'import { Mini } from \'./barrel\'\nconst { usePageScroll } = Mini\nexport default () => { usePageScroll(() => {}); return null }', ['onPageScroll'], { 'barrel.ts': 'export * from \'./runtime\'', 'runtime.ts': 'export * as Mini from \'@weapp-vite/react\'' }],
  ['value registered by a top-level statement', 'import { ShareCard } from \'./library\'\nconst registry = new Map()\nregistry.set(\'share\', ShareCard)\nexport default () => createElement(registry.get(\'share\'))', ['onShareAppMessage'], { 'library.tsx': library }],
  ['namespace members that cannot be determined', `${mini}const { View, ...rest } = Mini\nexport default () => { rest.usePageScroll(() => {}); return <View /> }`, ['onPageScroll', 'onShareAppMessage', 'onShareTimeline']],
  ['hook of a namespace nested in a module namespace', 'import * as UI from \'./ui\'\nexport default () => { UI.Mini.usePageScroll(() => {}); return null }', ['onPageScroll', 'onShareAppMessage', 'onShareTimeline'], { 'ui.ts': `${mini}export { Mini }` }],
  ['hook of a namespace nested in two module namespaces', 'import * as App from \'./app\'\nexport default () => { App.UI.Mini.usePageScroll(() => {}); return null }', ['onPageScroll', 'onShareAppMessage', 'onShareTimeline'], { 'app.ts': 'export * as UI from \'./ui\'', 'ui.ts': `${mini}export { Mini }` }],
])('enables exactly the events in use: %s', async (_name, source, expected, modules) => {
  expect(await analyze(source, modules)).toEqual(expected)
})

it('collects every used event and follows changed modules', async () => {
  const analyzePageEvents = createReactPageEventAnalyzer()
  const modules = {
    'panel.tsx': 'import { usePageScroll, useShareTimeline } from \'@weapp-vite/react\'\nexport const Panel = () => { useShareTimeline(() => ({})); usePageScroll(() => {}); return null }',
    'style.css': '',
  }
  const source = `${share}import styles from './style.css'\nimport { Panel } from './panel'\nexport default () => { useShareAppMessage(() => ({})); return <Panel className={styles.a} /> }`
  expect(await analyzePageEvents(source, page, createResolver(modules), failOnWarning)).toEqual(['onPageScroll', 'onShareAppMessage', 'onShareTimeline'])
  modules['panel.tsx'] = 'export const Panel = () => null'
  expect(await analyzePageEvents(source, page, createResolver(modules), failOnWarning)).toEqual(['onShareAppMessage'])
})

it('names a module it cannot parse and still analyzes the others', async () => {
  const warn = vi.fn()
  const resolver = createResolver({ 'broken.tsx': 'export const Broken = () => <', 'panel.tsx': panel })
  const source = 'import { Broken } from \'./broken\'\nimport { Panel } from \'./panel\'\nexport default () => <><Broken /><Panel /></>'
  expect(await createReactPageEventAnalyzer()(source, page, resolver, warn)).toEqual(['onShareAppMessage'])
  expect(warn.mock.calls).toEqual([[expect.stringContaining(`${root}/broken.tsx`)]])
})
