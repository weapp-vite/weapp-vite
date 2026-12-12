import { describe, expect, it } from 'vitest'
import { getUploadProjectConfig, resolveUploadPlatform } from './platforms'

describe('upload platform metadata', () => {
  it('resolves aliases and rejects platforms without an upload provider', () => {
    expect(resolveUploadPlatform('wechat')).toBe('weapp')
    expect(resolveUploadPlatform('baidu')).toBe('swan')
    expect(resolveUploadPlatform('douyin')).toBe('tt')
    expect(resolveUploadPlatform('web')).toBeUndefined()
    expect(resolveUploadPlatform('')).toBeUndefined()
  })

  it('reads the SDK project file and artifact root from the shared descriptor', () => {
    for (const [platform, fileName, rootKey] of [
      ['weapp', 'project.config.json', 'miniprogramRoot'],
      ['alipay', 'mini.project.json', 'miniprogramRoot'],
      ['tt', 'project.config.json', 'miniprogramRoot'],
      ['xhs', 'project.config.json', 'miniprogramRoot'],
      ['jd', 'project.config.json', 'miniprogramRoot'],
      ['swan', 'project.swan.json', 'smartProgramRoot'],
    ] as const) {
      expect(getUploadProjectConfig(platform)).toEqual({ fileName, rootKey })
    }
  })
})
