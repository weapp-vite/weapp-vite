import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { describe, expect, it } from 'vitest'
import { launch } from '../../mpcore/packages/simulator/src/testing'
import { APP_ROOT, DIST_ROOT, runBuild } from '../wevu-runtime.utils'

describe('wevu runtime template compat integration', { concurrent: false }, () => {
  it('compiles v-else-if and v-for destructure variants', async () => {
    await runBuild('weapp')

    const pageBase = path.join(DIST_ROOT, 'pages/template-compat/index')
    const wxml = await fs.readFile(`${pageBase}.wxml`, 'utf8')
    const script = await fs.readFile(`${pageBase}.js`, 'utf8')

    expect(wxml).toContain(`wx:elif="{{branch === 'elseIf'}}"`)

    const tupleItemMatch = wxml.match(/\{\{[^}]+\[0\]\}\} = \{\{[^}]+\[1\]\}\}/)
    expect(tupleItemMatch).not.toBeNull()

    expect(wxml).toContain(`wx:for="{{entryObjects}}"`)
    const objectItemMatch = wxml.match(/\{\{(__wv_item_\d+)\.key\}\} = \{\{\1\.value\}\}/)
    expect(objectItemMatch).not.toBeNull()

    // 数字范围绑定对对象返回空值，原生循环必须继续使用原对象的键和值。
    expect(wxml).toMatch(/wx:for="\{\{[\w$]+ \|\| \(summaryMap\)\}\}" wx:for-item="value" wx:for-index="key"/)

    expect(wxml).not.toContain(`.  = `)
    expect(script).toContain('summaryMap')
    expect(script).not.toContain('Object.fromEntries')

    const session = await launch({ projectPath: APP_ROOT })
    try {
      const page = await session.reLaunch('/pages/template-compat/index')
      const mapRows = async () => Promise.all((await page.$$('#map-entries text')).map(async row => (await row.text()).trim()))
      expect(await mapRows()).toEqual(['name = runtime', 'scope = e2e'])
      await page.callMethod('runE2E')
      expect(await mapRows()).toEqual(['name = runtime-e2e', 'scope = template'])
    }
    finally {
      await session.close()
    }
  })
})
