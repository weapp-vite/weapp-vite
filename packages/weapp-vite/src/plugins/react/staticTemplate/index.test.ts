import {
  WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME,
  WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME,
  WEAPP_REACT_EVENT_METHOD_NAME,
} from '@weapp-core/constants'
import { parse } from '@weapp-vite/wxml'
import { describe, expect, it } from 'vitest'
import { compileStaticReactPage } from './index'
import { ReactStaticTemplateUnsupportedError } from './types'

const source = `
import { useState } from 'react'
import { Button, Input, Text, View } from '@weapp-vite/react'

export function ReactStaticPage() {
  const [count, setCount] = useState(0)
  const [name, setName] = useState('React')
  return (
    <View className={\`page count-\${count}\`} style={{ padding: 16 }}>
      <Text id="count">{\`count:\${count}\`}</Text>
      <Button id="increment" onTap={() => setCount(value => value + 1)}>increment</Button>
      <Input id="name" value={name} onInput={event => setName(String(event.detail.value))} />
    </View>
  )
}
`

describe('static React template compiler', () => {
  it('emits native WXML and injects runtime binding slots', () => {
    const result = compileStaticReactPage(source, 'static.tsx')

    expect(result.template).toContain('<view class="{{slots.s0.className}}" style="padding:16px">')
    expect(result.template).toContain('<text id="count">{{slots.s1.text}}</text>')
    expect(result.template).toContain(`<button id="increment" bind:tap="${WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME}" data-sid="s2"`)
    expect(result.template).toContain('<input id="name" value="{{slots.s3.value}}" bindinput="__weapp_vite_react_event" data-sid="s3" />')
    expect(result.template).not.toContain('react_node_')
    expect(result.code).toContain('__slot="s0"')
    expect(result.code).toContain('__bindingFields="className"')
    expect(result.slots).toEqual([
      { bindings: ['className'], id: 's0', tag: 'view' },
      { bindings: ['text'], id: 's1', tag: 'text' },
      { bindings: [], id: 's2', tag: 'button' },
      { bindings: ['value'], id: 's3', tag: 'input' },
    ])
  })

  it('assigns one tap receiver per origin without moving native component bindings to ancestors', () => {
    const { template } = compileStaticReactPage(`
      import { createNativeComponent, Slot } from '@weapp-vite/react'
      const Card = createNativeComponent('native-card')
      export function Page({ tap }) {
        return <>
          <view onTapCapture={tap} onTap={tap}>
            <><button onTap={tap}><text>label</text></button></>
            <Card onTap={tap} onTapCapture={tap}><Slot /></Card>
          </view>
          <input onTap={tap} onInput={tap} />
        </>
      }
    `, 'tap.tsx')

    const bindings = parse(template).tokens.flatMap((tag) => {
      if (tag.kind !== 'tag' || tag.closing) {
        return []
      }
      const attrs = Object.fromEntries(tag.attributes.map(attr => [attr.name, attr.value]))
      return [[tag.name, attrs['data-sid'], attrs['data-react-tap-owner'], attrs['mark:reactTapOwner'], ...Object.keys(attrs).filter(name => name.endsWith('tap'))]]
    })
    expect(bindings).toEqual([
      ['view', 's0', 's0', 's0', 'capture-bind:tap', 'bind:tap'],
      ['button', 's1', 's1', 's1', 'bind:tap'],
      ['text', 's2', 's1', undefined],
      ['native-card', 's3', 's3', 's3', 'capture-bind:tap', 'bind:tap'],
      ['slot', 's4', 's3', 's3'],
      ['input', 's5', 's5', 's5', 'bind:tap'],
    ])
  })

  it.each([
    'export function Page() { return <text>page</text> }',
    'export default function Page() { return <text>page</text> }',
    'export default function () { return <text>page</text> }',
    'function Page() { return <text>page</text> }; export default Page',
    'export { Page as Screen, Page as default }; function Page() { return <text>page</text> }',
  ])('compiles the exported view rather than a private JSX helper: %s', (view) => {
    const result = compileStaticReactPage(`
      function Row() { return <button>private</button> }
      export type Props = { id: string }
      ${view}
    `, 'view.tsx')
    expect(result.template).toBe('<text>page</text>')
  })

  it('honors an explicitly selected local component without guessing from exports', () => {
    const module = 'export function A() { return <text>A</text> }; function B() { return <button>B</button> }'
    expect(compileStaticReactPage(module, 'views.tsx', 'B').template).toBe('<button>B</button>')
    expect(() => compileStaticReactPage(module, 'views.tsx', 'Missing')).toThrow('无法确定静态模板根组件')
  })

  it('serializes static output for both exparser and glass-easel', () => {
    const result = compileStaticReactPage(`
      import { Text } from '@weapp-vite/react'
      export function EscapedText() {
        return <Text title={'A "B" & C < D'}>A & B {'<'}</Text>
      }
    `, 'escaped.tsx')

    expect(result.template).toContain('title="A &quot;B&quot; &amp; C &lt; D"')
    expect(result.template).toContain('>A &amp; B&lt;</text>')
  })

  it('fails unsupported dynamic structures explicitly', () => {
    expect(() => compileStaticReactPage(`
      import { Text, View } from '@weapp-vite/react'
      export function ReactStaticPage({ visible }) {
        return <View>{visible && <Text>visible</Text>}</View>
      }
    `, 'dynamic.tsx')).toThrow('暂不支持动态结构表达式')
  })

  it.each([
    ['第三方组件', `import { Button } from 'third-party-ui'`],
    ['默认导入', `import Button from './button'`],
    ['本地组件', 'function Button() { return <view /> }'],
    ['仅类型声明导入', `import type { Button } from '@weapp-vite/react'; function Button() { return <view /> }`],
    ['仅类型说明符导入', `import { type Button } from '@weapp-vite/react'; function Button() { return <view /> }`],
  ])('does not compile a same-named %s as a host element', (_name, declaration) => {
    expect(() => compileStaticReactPage(`
      ${declaration}
      export function Page() { return <view><Button type="primary">Go</Button></view> }
    `, 'same-name.tsx')).toThrow('暂不支持动态组件 <Button>')
  })

  it('resolves host elements through their imported names', () => {
    const { template } = compileStaticReactPage(`
      import { Text as Label, View as Button } from '@weapp-vite/react'
      export function Page() { return <Button><Label>aliased</Label></Button> }
    `, 'aliased.tsx')
    expect(template).toBe('<view><text>aliased</text></view>')
  })

  it('compiles native component props, events and default slots', () => {
    const result = compileStaticReactPage(`
      import { createNativeComponent as bridge, Slot, Text, View } from '@weapp-vite/react'
      const NativeCard = bridge('native-card')
      function formatLabel(value) {
        return String(value)
      }
      export function InteropView({ label, onChange }) {
        return (
          <View>
            <NativeCard data-e2e-result={label} label={label} onValueChange={onChange}>
              <Text>projected</Text>
            </NativeCard>
            <NativeCard onChange={onChange} onValueChangeCapture={onChange} />
            <Slot />
          </View>
        )
      }
    `, 'interop.tsx')

    expect(result.nativeComponents).toEqual(['native-card'])
    expect(result.template).toContain('<native-card data-e2e-result="{{slots.s1[\'data-e2e-result\']}}" label="{{slots.s1.label}}" bind:value-change="__weapp_vite_react_event" data-sid="s1">')
    expect(result.template).toContain('<native-card bind:change="__weapp_vite_react_event" capture-bind:value-change="__weapp_vite_react_event" data-sid="s3" />')
    expect(result.template).toContain('<text>projected</text>')
    expect(result.template).toContain('<slot />')
    expect(result.code).toContain('__bindingFields="data-e2e-result,label"')
  })

  it('routes paired native tap bindings through separate React phases', () => {
    const result = compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const Card = createNativeComponent('native-card')
      export function Page({ capture, bubble }) {
        return <Card onTapCapture={capture} onTap={bubble} />
      }
    `, 'native-tap-phases.tsx')

    expect(result.template).toContain(`capture-bind:tap="${WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME}"`)
    expect(result.template).toContain(`bind:tap="${WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME}"`)
  })

  it('routes a single native bubble binding through the bubble-only dispatcher', () => {
    const result = compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const Card = createNativeComponent('native-card')
      export function Page({ bubble }) {
        return <Card onTap={bubble} />
      }
    `, 'native-tap-bubble-only.tsx')

    expect(result.template).toContain(`bind:tap="${WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME}"`)
    expect(result.template).not.toContain(WEAPP_REACT_EVENT_METHOD_NAME)
  })

  it('routes a single native capture binding through the capture-only dispatcher', () => {
    const result = compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const Card = createNativeComponent('native-card')
      export function Page({ capture }) {
        return <Card onTapCapture={capture} />
      }
    `, 'native-tap-capture-only.tsx')

    expect(result.template).toContain(`capture-bind:tap="${WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME}"`)
    expect(result.template).not.toContain(WEAPP_REACT_EVENT_METHOD_NAME)
  })

  it('mounts dynamic native props only after their first atomic slot snapshot', () => {
    const result = compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const NativeValue = createNativeComponent('native-value')
      export function BindingView({ value }) {
        return <><NativeValue value={value} /><NativeValue value={0} /></>
      }
    `, 'initial-native.tsx')
    const dynamicSlot = result.slots.find(slot => slot.bindings.includes('value'))!
    expect(result.template).toContain(`<block wx:if="{{slots.${dynamicSlot.id}}}"><native-value value="{{slots.${dynamicSlot.id}.value}}" /></block>`)
    expect(result.template).toContain('<native-value value="0" />')
    expect(result.template).not.toContain(`wx:if="{{slots.${dynamicSlot.id}.value}}"`)
  })

  it('does not let bridge files fall back when no static component can be selected', () => {
    expect(() => compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const NativeCard = createNativeComponent('native-card')
      function Row() { return <button>private</button> }
      export const InteropView = () => <NativeCard />
    `, 'interop-arrow.tsx')).toThrow('原生组件 bridge，组件结构必须可静态分析')
  })

  it('rejects a local component shadowing the native bridge', () => {
    expect(() => compileStaticReactPage(`
      import { createNativeComponent } from '@weapp-vite/react'
      const Card = createNativeComponent('native-card')
      export function Page({ Card }) { return <Card /> }
    `, 'shadowed-bridge.tsx')).toThrow(/原生组件 bridge.*动态组件 <Card>/)
  })

  it('rejects dynamic structures when a native component bridge is declared', () => {
    expect(() => compileStaticReactPage(`
      import { createNativeComponent, View } from '@weapp-vite/react'
      const NativeCard = createNativeComponent('native-card')
      export function InteropView({ visible }) {
        return <View>{visible && <NativeCard />}</View>
      }
    `, 'interop-dynamic.tsx')).toThrow('原生组件 bridge，组件结构必须可静态分析')
  })

  it.each([
    ['return null', 'if (!ready) return null'],
    ['another tree', 'if (!ready) { return <Text>loading</Text> }'],
    ['the same tag', 'if (!ready) { return <View>loading</View> }'],
    ['switch', 'switch (ready) { case false: return null }'],
    ['try', 'try { if (!ready) return null } catch { return null }'],
    ['unconditional return before the template', 'return null'],
  ])('rejects a component whose other return paths may render a different structure: %s', (_name, statement) => {
    const source = `import { Text, View } from '@weapp-vite/react'
export default function Home({ ready }) {
  ${statement}
  return <View>ready</View>
}`
    expect(() => compileStaticReactPage(source, 'src/pages/home/index.tsx', 'default')).toThrow(ReactStaticTemplateUnsupportedError)
  })

  it('uses the implementation of an overloaded default export', () => {
    const source = `import { View } from '@weapp-vite/react'
export default function Home(): null
export default function Home() { return <View>ready</View> }`
    expect(compileStaticReactPage(source, 'src/pages/home/index.tsx', 'default').template).toContain('<view>ready</view>')
  })

  it('ignores returns that belong to nested functions', () => {
    const source = `import { Text } from '@weapp-vite/react'
export default function Home({ items }) {
  function first() { if (!items) return null; return items[0] }
  const label = items.map(item => { if (!item) { return '' } return item }).join()
  const api = { read() { return label }, get value() { return first() } }
  return <Text>{api.read()}</Text>
}`
    expect(compileStaticReactPage(source, 'src/pages/home/index.tsx', 'default').template).toContain('<text>{{slots.s0.text}}</text>')
  })
})
