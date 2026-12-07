import { expect, it } from 'vitest'
import { compileVueFile } from './index'

it.each([false, true])('publishes one pick fallback diagnostic with other template warnings: %s', async (withTemplateWarning) => {
  const warnings: string[] = []
  const ordinaryWarning = withTemplateWarning ? '<view v-bind="rows" />' : ''
  const result = await compileVueFile(`
    <script setup>
    import Shell from './Shell.vue'
    const rows = { a: 'A' }
    const key = 'a'
    </script>
    <template>
      ${ordinaryWarning}
      <Shell><template #action="{ value }"><view>{{ rows[key] }} {{ value }}</view></template></Shell>
    </template>
  `, 'src/pages/gap.vue', { isPage: true, autoSetDataPick: true, warn: message => warnings.push(message) })

  expect(result.diagnostics?.map(diagnostic => diagnostic.code)).toEqual(withTemplateWarning ? ['WV1001', 'WV1011'] : ['WV1011'])
  expect(warnings.filter(message => message.includes('未生成 setData.pick'))).toHaveLength(1)
})
