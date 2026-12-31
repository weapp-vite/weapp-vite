import { createHash } from 'node:crypto'
import { beforeEach, expect, it, vi } from 'vitest'
import { compileJsxFile } from './jsx/compileJsxFile'
import { parseVueFile } from './vue/transform/compileVueFile/parse'

const parse = vi.hoisted(() => vi.fn())
vi.mock('../utils/babel', async (original) => {
  const actual = await original<typeof import('../utils/babel')>()
  parse.mockImplementation(actual.parse)
  return { ...actual, parse }
})

beforeEach(() => {
  parse.mockClear()
})

it('hashes the original options once even when a preceding JSON macro shifts offsets', async () => {
  for (const name of ['Alpha', 'Bravo', 'Alpha']) {
    const statement = `defineOptions({ name: '${name}' })`
    const setup = `defineComponentJson({ component: true, title: '😀' })\n${statement}\nconst msg = 'ok'`
    const result = await parseVueFile(`<script setup lang="ts">${setup}</script>`, 'Card.vue')
    expect(result.defineOptionsHash).toBe(createHash('sha256').update(statement).digest('hex').slice(0, 12))
    expect(result.scriptSetupMacroConfig).toEqual({ component: true, title: '😀' })
    const code = result.descriptorForCompile.scriptSetup!.content
    expect(code).toContain(name)
    expect(code).toContain('const msg = \'ok\'')
    expect(code).not.toContain('defineComponentJson')
    expect(parse.mock.calls.filter(([source]) => source === setup)).toHaveLength(1)
    parse.mockClear()
  }
})

it('shares the original TSX offsets and keeps the rewritten script independent', async () => {
  const filename = '/project/src/pages/user/index.tsx'
  const source = `import { definePageJson } from 'weapp-vite'
import { defineComponent } from 'wevu'
definePageJson({ navigationBarTitleText: '😀' })
export default defineComponent({ render() { return <view>{this.title}</view> } })`
  const result = await compileJsxFile(source, filename, { isPage: true })
  expect(parse.mock.calls.filter(([code]) => code === source)).toHaveLength(1)
  expect(JSON.parse(result.config!)).toMatchObject({ navigationBarTitleText: '😀' })
  expect(result.bindingManifest?.sourceFile).toBe(filename)
  expect(result.template).toContain('title')
  expect(result.script).not.toContain('definePageJson')
  expect(result.script).not.toContain('<view>')
  await expect(compileJsxFile(source.replace('this.title', 'this.'), filename))
    .rejects
    .toThrow(`解析 ${filename} 中的 <script setup> 失败`)
})
