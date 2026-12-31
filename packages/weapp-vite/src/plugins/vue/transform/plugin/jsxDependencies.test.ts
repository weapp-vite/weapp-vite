import type { CompilerContext } from '../../../../context'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { rolldown } from 'rolldown'
import { expect, it } from 'vitest'
import * as vue from 'vue'
import { computed } from 'wevu'
import { compileJsxFile, WE_VU_COMPILER_REACTIVITY_MODULE_ID, WE_VU_COMPILER_RUNTIME_MODULE_ID, WE_VU_COMPILER_TEMPLATE_MODULE_ID } from 'wevu/compiler'
import * as runtime from '../../../../../../../packages-runtime/wevu/src/internal-runtime'
import * as template from '../../../../../../../packages-runtime/wevu/src/internal-template'
import * as reactivity from '../../../../../../../packages-runtime/wevu/src/reactivity'
import { callPluginHook } from '../../../../../test/pluginHook'
import { setCompilerSourceSnapshot } from '../../../utils/sourceSnapshot'
import { createVueTransformPlugin } from './index'

it('shares a file-backed singleton with ordinary Vue even when JSX also uses an indirect Vue composable', async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'jsx-singleton-')))
  try {
    const files = {
      'main.js': `export { store as app, make as ordinary } from './App.vue'
        export { store as child, make as adapted } from './Child.tsx'`,
      'App.vue': `export { store, make } from './barrel.ts'`,
      'Child.tsx': `export { store, make } from './barrel.ts'`,
      'barrel.ts': `export { store } from './store.ts'; export { make } from './useCounter.ts'`,
      'store.ts': `import type { Ref } from 'vue'; import { marker } from './state.ts'
        export const store = { id: initialize(), marker }`,
      'state.ts': `export { version as marker } from 'vue'`,
      'useCounter.ts': `export { ref as make } from 'vue'`,
    }
    await Promise.all(Object.entries(files).map(([file, source]) => writeFile(path.join(root, file), source)))
    const plugin = createVueTransformPlugin({ configService: { cwd: root, absoluteSrcRoot: root, isDev: true } } as CompilerContext)
    const modules: Record<string, object> = { vue, [WE_VU_COMPILER_REACTIVITY_MODULE_ID]: reactivity }
    async function evaluate() {
      const bundle = await rolldown({
        input: path.join(root, 'main.js'),
        moduleTypes: { '.vue': 'js' },
        external: Object.keys(modules),
        plugins: [{
          name: plugin.name,
          resolveId: plugin.resolveId,
          // 原生 Rolldown 没有 Vite 的 query 文件加载器。
          load: async id => id.includes('?') ? { code: await readFile(id.split('?')[0]!, 'utf8'), moduleType: 'ts' } : null,
          transform(code, id) {
            if (!id.endsWith('.tsx') && !id.endsWith('.vue')) {
              return callPluginHook(plugin.transform, this, code, id)
            }
          },
        }],
      })
      try {
        const { output } = await bundle.generate({ format: 'cjs', exports: 'named' })
        let initialized = 0
        const page = runInNewContext(`${output[0]!.code}; exports`, {
          exports: {},
          initialize: () => ++initialized,
          require: (id: string) => modules[id],
        })
        expect(initialized).toBe(1)
        expect(page.app).toBe(page.child)
        return page
      }
      finally {
        await bundle.close()
      }
    }

    const first = await evaluate()
    expect(first.ordinary).toBe(vue.ref)
    expect(first.adapted).toBe(reactivity.ref)

    const composable = path.join(root, 'useCounter.ts')
    await writeFile(composable, 'export const make = () => 1')
    await callPluginHook(plugin.watchChange, {}, composable, { event: 'update' })
    const next = await evaluate()
    expect(next.adapted).toBe(next.ordinary)
    expect(next.adapted()).toBe(1)

    await writeFile(composable, files['useCounter.ts'])
    await callPluginHook(plugin.watchChange, {}, composable, { event: 'update' })
    expect((await evaluate()).adapted).toBe(reactivity.ref)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps a JSX render subscribed to local composables without changing the same module in the Vue graph', async () => {
  const entry = '/project/src/Counter.tsx'
  const compiled = await compileJsxFile(`import { usePair } from '@/counter?client'
    export { factory as vendor } from 'vendor'
    export { batch, version } from './barrel'
    export { fragment, slot, named, member } from '@/counter?client'
    const counts = usePair()
    export const increment = (i: number) => counts[i].value++
    export const Counter = () => <view>{counts.reduce((n, count) => n + count.value, 0)}</view>`, entry)
  const files: Record<string, string> = {
    '/project/src/main.js': `export * from './Counter.tsx'; export { factory as ordinary } from './barrel'`,
    [entry]: compiled.script!,
    '/project/src/counter.js': `import { factory, all, ref as create, make, forwarded } from './barrel'
      import * as V from 'vue'
      export const { Fragment: fragment, renderSlot: slot } = V
      export { useSlots as named } from 'vue'
      export const member = V.useSlots
      export const usePair = () => {
        const _ref = V.ref(0)
        const { ref: local, version } = V
        if (!version) throw new Error('Missing Vue version')
        let assigned, rest
        const ns = ({ ref: assigned, ...rest } = V)
        if (ns !== V || !ns.h || rest.computed !== all.computed) throw new Error('Lost namespace exports')
        const alias = V
        const { createVNode, useSlots } = V
        if (createVNode !== all.createVNode || useSlots !== all.useSlots) throw new Error('Detached slot context')
        return [factory(0), _ref, all.ref(0), create(0), make(), forwarded(0), local(0), assigned(0), alias.ref(0)]
      }`,
    '/project/src/barrel.ts': `export * from './helpers'; export * from 'vue'`,
    '/project/src/helpers.ts': `import { ref as local } from 'vue'
      export { ref as factory, version } from 'vue'
      export * as all from 'vue'
      export { ref as forwarded } from './barrel'
      export const batch = 'local'
      export const make = () => local(0)`,
    '/project/node_modules/vendor/index.js': `export { ref as factory } from 'vue'`,
  }
  const modules: Record<string, object> = {
    vue,
    [WE_VU_COMPILER_RUNTIME_MODULE_ID]: runtime,
    [WE_VU_COMPILER_TEMPLATE_MODULE_ID]: template,
    [WE_VU_COMPILER_REACTIVITY_MODULE_ID]: reactivity,
  }
  const configService = { cwd: '/project', absoluteSrcRoot: '/project/src' }
  setCompilerSourceSnapshot(configService, new Map(Object.entries(files)))
  const plugin = createVueTransformPlugin({ configService } as CompilerContext)
  const bundle = await rolldown({
    input: '/project/src/main.js',
    plugins: [
      {
        name: plugin.name,
        resolveId: plugin.resolveId,
        load: plugin.load,
        transform(code, id) {
          if (id !== entry) {
            return callPluginHook(plugin.transform, this, code, id)
          }
        },
      },
      {
        name: 'project-inputs',
        resolveId(id) {
          if (id in modules) {
            return { id, external: true }
          }
          if (id === 'vendor') {
            return '/project/node_modules/vendor/index.js'
          }
          if (id === '@/counter?client') {
            return '/project/src/counter.js?client'
          }
          const file = id.replace(/^\.\//, '/project/src/')
          return file in files ? file : `${file}.ts`
        },
        load(id) {
          const [filename, query] = id.split('?')
          if (filename === '/project/src/counter.js' && !new URLSearchParams(query).has('client')) {
            throw new Error('Lost the composable query')
          }
          return files[filename!]
        },
      },
    ],
  })
  try {
    const { output } = await bundle.generate({ format: 'cjs', exports: 'named' })
    const page = runInNewContext(`${output[0]!.code}; exports`, { exports: {}, require: (id: string) => modules[id] })
    const owner = {}
    const text = computed(() => runtime.normalizeJsxIsland.call(owner, page.Counter(), 'child', template)?.children?.[0]?.text)
    expect(text.value).toBe('0')
    for (let i = 0; i < 9; i++) {
      page.increment(i)
      expect(text.value).toBe(String(i + 1))
    }
    expect(page.fragment).toBe(runtime.Fragment)
    expect(page.slot).toBe(runtime.renderSlot)
    expect(page.named).toBe(runtime.useSlots)
    expect(page.member).toBe(runtime.useSlots)
    expect(page.batch).toBe('local')
    expect(page.version).toBe(vue.version)
    expect(page.vendor).toBe(vue.ref)
    expect(page.ordinary).toBe(vue.ref)
  }
  finally {
    await bundle.close()
  }
})
