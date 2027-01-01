import type { MpPlatform } from '@weapp-core/shared'
import type { TestJsFormat } from '../utils/jsFormat'
import { fs } from '@weapp-core/shared/node'
import { describe, expect, it } from 'vitest'
import { BUILD_VERIFICATION_CAPABILITIES } from '../platforms/verification'
import { resolvePlatformMatrix } from '../utils/platform-matrix'
import {
  buildWevuJsxApp,
  collectGeneratedScripts,
  resolveWevuJsxPageOutput,
  WEVU_JSX_DIST_ROOT,
} from '../utils/wevu-jsx-tsx'

const forDirectives: Record<MpPlatform, string> = {
  weapp: 'wx:for',
  alipay: 'a:for',
  tt: 'tt:for',
  swan: 's-for',
  jd: 'wx:for',
  xhs: 'wx:for',
}
const enabledPlatforms = resolvePlatformMatrix(BUILD_VERIFICATION_CAPABILITIES.map(item => item.id), {
  localDefault: 'weapp',
})
const enabledCases = BUILD_VERIFICATION_CAPABILITIES.flatMap(({ expectation }) => {
  const { platform } = expectation
  if (!enabledPlatforms.includes(platform)) {
    return []
  }
  const formats: Array<TestJsFormat | undefined> = platform === 'weapp' ? ['esm', 'cjs'] : [undefined]
  return formats.map(format => ({ ...expectation, format, directive: forDirectives[platform] }))
})

describe('wevu JSX/TSX build outputs', { concurrent: false }, () => {
  it.each(enabledCases)('builds $platform $format JSX/TSX outputs', async ({ directive, eventAttr, format, platform, templateExt }) => {
    await buildWevuJsxApp(platform, format)

    const appConfig = JSON.parse(await fs.readFile(`${WEVU_JSX_DIST_ROOT}/app.json`, 'utf8')) as {
      pages: string[]
    }
    expect(appConfig.pages).toEqual(expect.arrayContaining([
      'pages/jsx-basic/index',
      'pages/tsx-basic/index',
      'pages/vue-tsx/index',
      'pages/setup-render/index',
      'pages/sfc-script-jsx/index',
      'pages/sfc-script-setup-tsx/index',
    ]))

    const tsxOutput = resolveWevuJsxPageOutput('pages/tsx-basic/index', platform)
    const setupOutput = resolveWevuJsxPageOutput('pages/setup-render/index', platform)
    const sfcJsxOutput = resolveWevuJsxPageOutput('pages/sfc-script-jsx/index', platform)
    const sfcSetupOutput = resolveWevuJsxPageOutput('pages/sfc-script-setup-tsx/index', platform)
    const [tsxTemplate, tsxScript, tsxConfig, setupTemplate, sfcJsxTemplate, sfcSetupScript] = await Promise.all([
      fs.readFile(tsxOutput.template, 'utf8'),
      fs.readFile(tsxOutput.script, 'utf8'),
      fs.readJSON(tsxOutput.config) as Promise<unknown>,
      fs.readFile(setupOutput.template, 'utf8'),
      fs.readFile(sfcJsxOutput.template, 'utf8'),
      fs.readFile(sfcSetupOutput.script, 'utf8'),
    ])

    expect(tsxOutput.template).toMatch(`index.${templateExt}`)
    // JSX 模板输出使用紧凑事件名，原生基线中的 bind:tap 对应 bindtap。
    expect(tsxTemplate).toContain(`${eventAttr.replace(':', '')}="__weapp_vite_jsx_island"`)
    expect(tsxTemplate).toContain(`${directive}="{{features}}"`)
    expect(tsxTemplate).toContain('data-wv-jsx-island="i0"')
    expect(tsxTemplate).toContain('template name="__wv_jsx_node"')
    expect(tsxTemplate).toContain('跨文件静态 JSX fragment')
    expect(tsxTemplate).toContain('跨文件参数化 JSX factory')
    expect(tsxScript).toContain('__wv_jsx_islands')
    expect(tsxScript).not.toContain('<view')
    expect(tsxConfig).toMatchObject({
      usingComponents: {
        'info-card': '/components/info-card/index',
      },
    })
    expect(setupTemplate).toContain('setup count:')
    expect(sfcJsxTemplate).toContain('SFC script JSX')
    expect(sfcSetupScript).toContain('setup-tsx-ready')
    expect(sfcSetupScript).not.toContain('<text')
    const functional = resolveWevuJsxPageOutput('components/functional-card/index', platform)
    const model = resolveWevuJsxPageOutput('pages/vue-tsx/index', platform)
    const modelTemplate = await fs.readFile(model.template, 'utf8')
    expect(await fs.readJSON(sfcSetupOutput.config)).toMatchObject({
      usingComponents: { 'functional-card': '/components/functional-card/index' },
    })
    expect(await fs.readFile(functional.template, 'utf8')).toContain('id="functional-label"')
    expect(modelTemplate).toContain('<scroll-view ')
    expect(modelTemplate).toContain('scroll-y="{{props.scrollY}}"')
    const input = modelTemplate.match(/<input\b[^>]+>/)?.[0]
    expect(input).toContain('data-wv-jsx-handler="{{events}}"')
    expect(modelTemplate.match(/<input\b/g)).toHaveLength(1)
    expect(input).toContain(`${platform === 'alipay' ? 'onInput' : 'bindinput'}="__weapp_vite_jsx_island"`)
    expect(input).toContain(`${platform === 'alipay' ? 'onConfirm' : 'bindconfirm'}="__weapp_vite_jsx_island"`)

    const scripts = await collectGeneratedScripts()
    expect(scripts.length).toBeGreaterThan(0)
    for (const generated of scripts) {
      expect(generated.code, generated.relativePath).not.toMatch(/\beval\s*\(/)
      expect(generated.code, generated.relativePath).not.toContain('new Function')
      expect(generated.code, generated.relativePath).not.toMatch(/\bfrom\s*["']vue["']/)
    }
  })
})
