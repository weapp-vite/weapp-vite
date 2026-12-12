import path from 'node:path'
import process from 'node:process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareUpload } from './prepare'
import { executeUpload } from './process'
import { validateUploadProject } from './project'
import { uploadProject } from './uploadProject'

vi.mock('./prepare', () => ({ prepareUpload: vi.fn() }))
vi.mock('./process', () => ({ executeUpload: vi.fn() }))
vi.mock('./project', () => ({ validateUploadProject: vi.fn() }))

describe('standalone upload entry', () => {
  const projectDir = path.resolve('/project')

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prepareUpload).mockResolvedValue({ secrets: ['token'], run: vi.fn() })
    vi.mocked(executeUpload).mockResolvedValue({ qrCodeUrl: 'https://example.test/qr' })
    vi.mocked(validateUploadProject).mockResolvedValue(undefined)
  })

  it('validates the built project, prepares credentials and executes the platform SDK', async () => {
    const result = await uploadProject({
      platform: 'weapp',
      cwd: projectDir,
      projectPath: projectDir,
      appid: 'wx-fixture',
      version: '1.2.3',
      desc: 'release',
      env: {},
    })

    expect(validateUploadProject).toHaveBeenCalledWith({
      platform: 'weapp',
      projectPath: projectDir,
      outDir: projectDir,
      sourceConfigPath: undefined,
    })
    expect(prepareUpload).toHaveBeenCalledWith('weapp', expect.objectContaining({
      projectPath: projectDir,
      appid: 'wx-fixture',
      version: '1.2.3',
    }), 'upload')
    expect(executeUpload).toHaveBeenCalledWith('weapp', expect.objectContaining({ projectPath: projectDir }), ['token'], 'upload', {})
    expect(result).toEqual({ qrCodeUrl: 'https://example.test/qr' })
  })

  it('defaults cwd and env for standalone calls', async () => {
    await uploadProject({
      platform: 'jd',
      projectPath: 'miniprogram',
      version: '1.2.3',
      desc: 'release',
    })

    expect(prepareUpload).toHaveBeenCalledWith('jd', expect.objectContaining({
      cwd: process.cwd(),
      projectPath: path.resolve(process.cwd(), 'miniprogram'),
      env: process.env,
    }), 'upload')
  })

  it('uses an explicit output directory and preview action', async () => {
    await uploadProject({
      platform: 'swan',
      cwd: projectDir,
      projectPath: projectDir,
      outDir: path.join(projectDir, 'dist'),
      sourceConfigPath: path.join(projectDir, 'project.swan.json'),
      version: '1.2.3',
      desc: 'preview',
      env: {},
    }, 'preview', { timeoutMs: 1000 })

    expect(validateUploadProject).toHaveBeenCalledWith({
      platform: 'swan',
      projectPath: projectDir,
      outDir: path.join(projectDir, 'dist'),
      sourceConfigPath: path.join(projectDir, 'project.swan.json'),
    })
    expect(executeUpload).toHaveBeenCalledWith('swan', expect.any(Object), ['token'], 'preview', { timeoutMs: 1000 })
  })

  it('resolves relative project and output directories against cwd', async () => {
    await uploadProject({
      platform: 'weapp',
      cwd: projectDir,
      projectPath: 'miniprogram',
      outDir: 'miniprogram/dist',
      version: '1.2.3',
      desc: 'release',
      env: {},
    })

    expect(validateUploadProject).toHaveBeenCalledWith({
      platform: 'weapp',
      projectPath: path.join(projectDir, 'miniprogram'),
      outDir: path.join(projectDir, 'miniprogram', 'dist'),
      sourceConfigPath: undefined,
    })
    expect(executeUpload).toHaveBeenCalledWith('weapp', expect.objectContaining({
      projectPath: path.join(projectDir, 'miniprogram'),
    }), ['token'], 'upload', {})
  })
})
