import { describe, expect, it } from 'vitest'
import { createAnalysisFixture } from './testSupport'

const component = `<script setup>import { label } from './shared'; const text = label()</script><template><text>{{ text }}</text></template>`
const shared = `import { tag } from './leaf'; export function label() { return \`\${tag}\` }`
const simple = `export const tag = 'plain'`
const complex = 'export const tag = {}'

describe('native slot context module cache freshness', () => {
  it.each([false, true])('does not publish stale reads after eviction (replacement already loaded: %s)', async (replace) => {
    const file = '/project/leaf.ts'
    const fixture = createAnalysisFixture({ '/project/shared.ts': shared, [file]: simple })
    const read = fixture.options.sfcSrc!.readFile!
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    let hold = true
    fixture.options.sfcSrc!.readFile = async (id) => {
      const source = await read(id)
      if (id === file && hold) {
        hold = false
        started.resolve()
        await release.promise
      }
      return source
    }
    const pending = fixture.analyze(component, '/project/A.vue')
    await started.promise
    fixture.files.set(file, complex)
    fixture.cache.delete(file)
    if (replace) {
      await fixture.analyze(`<script setup>import './leaf'</script>`, '/project/Other.vue')
    }
    release.resolve()
    await pending
    const next = await fixture.analyze(component, '/project/B.vue')
    expect(next.required).toBe(true)
    expect(next.dependencies).toContain(file)
  })

  it('revalidates transitive resolution when a higher priority file appears and disappears', async () => {
    const fixture = createAnalysisFixture({
      '/project/shared.ts': `export { label } from './relay'`,
      '/project/relay.ts': shared,
      '/project/leaf.js': simple,
    })
    const next = '/project/leaf.ts'
    expect((await fixture.analyze(component)).required).toBe(false)
    fixture.files.set(next, complex)
    fixture.cache.delete(next)
    const changed = await fixture.analyze(component)
    expect(changed.required).toBe(true)
    expect(changed.dependencies).toContain(next)
    expect(changed.dependencies).not.toContain('/project/leaf.js')
    fixture.files.delete(next)
    fixture.cache.delete(next)
    expect((await fixture.analyze(component)).required).toBe(false)
  })

  it('rejects a validated sibling evicted while another resolution is pending', async () => {
    const fixture = createAnalysisFixture({
      '/project/shared.ts': `${shared}; import './other'`,
      '/project/leaf.ts': simple,
      '/project/other.ts': 'export const other = 1',
    })
    expect((await fixture.analyze(component)).required).toBe(false)
    const resolve = fixture.options.sfcSrc!.resolveId!
    const entered = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    fixture.options.sfcSrc!.resolveId = async (source, importer) => {
      if (source === './other') {
        entered.resolve()
        await resume.promise
      }
      return resolve(source, importer)
    }
    const pending = fixture.analyze(component)
    await entered.promise
    fixture.files.set('/project/leaf.ts', complex)
    fixture.cache.delete('/project/leaf.ts')
    resume.resolve()
    expect((await pending).required).toBe(true)
  })

  it('reuses only static requests after clearing the entire host cache', async () => {
    const fixture = createAnalysisFixture({
      '/project/shared.ts': `import './seed'; export function label() { return 1 }`,
      '/project/seed.ts': `import { inject } from 'wevu'; export const tag = inject('token')`,
    })
    expect((await fixture.analyze(component)).required).toBe(true)
    fixture.cache.clear()
    expect((await fixture.analyze(component)).required).toBe(true)
    fixture.files.set('/project/seed.ts', simple)
    fixture.cache.clear()
    const restored = await fixture.analyze(component)
    expect(restored.required).toBe(false)
    expect(restored.dependencies).toContain('/project/seed.ts')
  })

  it('never reuses an importer path or classification for identical script text in another directory', async () => {
    const source = `import './local'; export function label() { return 1 }`
    const fixture = createAnalysisFixture({
      '/project/a/shared.ts': source,
      '/project/a/local.ts': `import { inject } from 'wevu'; export const value = inject('token')`,
      '/project/b/shared.ts': source,
      '/project/b/local.ts': simple,
    })
    expect((await fixture.analyze(component, '/project/a/Root.vue')).required).toBe(true)
    const other = await fixture.analyze(component, '/project/b/Root.vue')
    expect(other.required).toBe(false)
    expect(other.dependencies).toContain('/project/b/local.ts')
    expect(other.dependencies).not.toContain('/project/a/local.ts')
  })

  it('tracks a resolver switching from an SFC to a script', async () => {
    const fixture = createAnalysisFixture({
      '/project/shared.ts': shared,
      '/project/leaf.vue': '<template><text/></template>',
      '/project/leaf.ts': simple,
    })
    const resolve = fixture.options.sfcSrc!.resolveId!
    let target = '/project/leaf.vue'
    fixture.options.sfcSrc!.resolveId = async (source, importer) => source === './leaf' ? target : resolve(source, importer)
    expect((await fixture.analyze(component)).required).toBe(true)
    target = '/project/leaf.ts'
    const result = await fixture.analyze(component)
    expect(result.required).toBe(false)
    expect(result.dependencies).not.toContain('/project/leaf.vue')
  })

  it.each(['require<any>', '(require)', String.raw`r\u0065quire`, 'import // comment\u2028', 'import // comment\u2029'])('tracks %s in components and shared scripts even after a context seed', async (callee) => {
    const fixture = createAnalysisFixture({
      '/project/seed.ts': `import { inject } from 'wevu'; export const seed = inject('token')`,
      '/project/extra.ts': simple,
      '/project/helper.ts': simple,
      '/project/shared.ts': `import './seed'; export const loaded = ${callee}('./helper')`,
    })
    const result = await fixture.analyze(`<script setup lang="ts">import './shared'; const loaded = ${callee}('./extra')</script>`)
    expect(result.required).toBe(true)
    expect(result.dependencies).toEqual(expect.arrayContaining(['/project/extra.ts', '/project/helper.ts']))
  })
})
