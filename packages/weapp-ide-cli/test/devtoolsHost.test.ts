import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assertWechatDevtoolsHost, assertWechatDevtoolsPort, isWechatDevtoolsTargetExecutable, listWindowsWechatDevtoolsProcesses, resolveWechatDevtoolsInstallationRoot } from '../src/devtoolsTarget/host'

const execute = vi.hoisted(() => vi.fn())
vi.mock('execa', () => ({ execa: execute }))
let root: string
function target() {
  const installation = path.posix.join(root.replaceAll('\\', '/'), 'selected.app')
  return { cliPath: `${installation}/Contents/MacOS/cli`, appPath: `${installation}/Contents/Resources/app.asar`, installationId: 'selected', profileDir: path.join(root, 'data', 'selected') }
}
function executable(installation = 'selected.app') {
  return path.posix.join(root.replaceAll('\\', '/'), installation, 'Contents', 'MacOS', 'Electron')
}
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'wechat-host-'))
  execute.mockReset()
})
afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(root, { recursive: true, force: true })
})

describe('DevTools host ownership', () => {
  it('permits startup with no singleton owner and does not inspect unrelated processes', async () => {
    await assertWechatDevtoolsHost(target(), { platform: 'darwin' })
    expect(execute).not.toHaveBeenCalled()
  })

  it.each([
    { platform: 'darwin', appPath: String.raw`/fixture/selected\literal.app/Contents/Resources/app.asar/`, expected: String.raw`/fixture/selected\literal.app` },
    { platform: 'linux', appPath: String.raw`/fixture/selected\literal/resources/app.asar/`, expected: String.raw`/fixture/selected\literal` },
    { platform: 'win32', appPath: 'C:\\Tools\\WeChat\\resources\\app.asar\\', expected: 'c:/tools/wechat' },
  ] as const)('normalizes installation roots according to $platform pathname semantics', ({ platform, appPath, expected }) => {
    expect(resolveWechatDevtoolsInstallationRoot({ ...target(), appPath }, platform)).toBe(expected)
  })

  it.each(['darwin', 'linux'] as const)('does not confuse a literal backslash with a directory separator on %s', async (platform) => {
    const installation = String.raw`/fixture/selected\literal.app`
    const selected = { ...target(), appPath: `${installation}/${platform === 'darwin' ? 'Contents/Resources' : 'resources'}/app.asar` }
    const sharedLock = path.join(path.dirname(selected.profileDir), 'SingletonLock')
    let image = '/fixture/selected/literal.app/host'
    vi.spyOn(fs, 'readlink').mockImplementation(async (file) => {
      if (file === sharedLock) {
        return `test-host-${process.pid}`
      }
      if (file === `/proc/${process.pid}/exe`) {
        return image
      }
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    })
    execute.mockImplementation(async () => ({ exitCode: 0, stdout: image }))
    await expect(assertWechatDevtoolsHost(selected, { platform })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
    image = `${installation}/host`
    await assertWechatDevtoolsHost(selected, { platform })
    const nested = { ...selected, appPath: selected.appPath.replace('\\', '/') }
    await expect(assertWechatDevtoolsHost(nested, { platform })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
  })

  it('rejects another installation that owns the shared singleton even at the same product version', async () => {
    const sharedLock = path.join(root, 'data', 'SingletonLock')
    const readLink = vi.spyOn(fs, 'readlink').mockImplementation(async (file) => {
      if (file === sharedLock) {
        return `test-host-${process.pid}`
      }
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    })
    execute.mockResolvedValue({ exitCode: 0, stdout: executable('other.app') })
    await expect(assertWechatDevtoolsHost(target(), { platform: 'darwin' })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
    execute.mockResolvedValue({ exitCode: 0, stdout: executable() })
    await assertWechatDevtoolsHost(target(), { platform: 'darwin' })
    execute.mockResolvedValue({ exitCode: 1, stdout: '' })
    await assertWechatDevtoolsHost(target(), { platform: 'darwin' })
    expect(readLink).toHaveBeenCalledWith(sharedLock)
  })

  it('checks TCP listener executable ownership before allowing an explicit port', async () => {
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: `p${process.pid}\n` }).mockResolvedValueOnce({ exitCode: 0, stdout: executable('other.app') })
    await expect(assertWechatDevtoolsPort(target(), 22001, { platform: 'darwin' })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: `p${process.pid}\n` }).mockResolvedValueOnce({ exitCode: 0, stdout: executable() })
    await assertWechatDevtoolsPort(target(), 22001, { platform: 'darwin' })
    expect(execute).toHaveBeenCalledWith('lsof', ['-nP', '-iTCP:22001', '-sTCP:LISTEN', '-Fp'], expect.objectContaining({ reject: false, timeout: 3_000 }))
  })

  it.each([
    ['darwin', { exitCode: 1, stdout: '' }],
    ['win32', { exitCode: 0, stdout: '[]' }],
  ] as const)('classifies a missing %s listener separately from an installation mismatch', async (platform, result) => {
    execute.mockResolvedValueOnce(result)
    await expect(assertWechatDevtoolsPort(target(), 22001, { platform })).rejects.toMatchObject({
      code: 'WECHAT_DEVTOOLS_PORT_NOT_LISTENING',
    })
  })

  it('rejects unavailable listener inspection instead of trusting the port number', async () => {
    execute.mockRejectedValueOnce(new Error('inspection unavailable'))
    await expect(assertWechatDevtoolsPort(target(), 22001, { platform: 'darwin' })).rejects.toThrow('Unable to verify')
  })

  it('does not classify lsof failures as a missing listener', async () => {
    execute.mockResolvedValueOnce({ exitCode: 1, stdout: '', stderr: 'lsof: permission denied' })
    await expect(assertWechatDevtoolsPort(target(), 22001, { platform: 'darwin' })).rejects.toMatchObject({
      code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH',
    })
  })

  it('uses Windows listener PIDs and executable paths with case-insensitive comparison', async () => {
    const selected = { ...target(), cliPath: 'C:\\Tools\\WeChat\\cli.bat', appPath: 'C:\\Tools\\WeChat\\resources\\app.asar' }
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 123, ExecutablePath: 'c:\\tools\\wechat\\wechatdevtools.exe' }]) })
    await assertWechatDevtoolsPort(selected, 22001, { platform: 'win32' })
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 124, ExecutablePath: 'C:\\Other\\wechatdevtools.exe' }]) })
    await expect(assertWechatDevtoolsHost(selected, { platform: 'win32' })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
  })

  it('bounds Windows cold inspection while respecting smaller caller budgets and cancellation', async () => {
    const signal = new AbortController().signal
    execute.mockResolvedValue({ exitCode: 0, stdout: '[]' })
    await assertWechatDevtoolsHost(target(), { platform: 'win32', signal })
    expect(execute).toHaveBeenLastCalledWith('powershell.exe', expect.any(Array), expect.objectContaining({ timeout: 30_000, cancelSignal: signal }))
    await assertWechatDevtoolsHost(target(), { platform: 'win32', timeout: 500, signal })
    expect(execute).toHaveBeenLastCalledWith('powershell.exe', expect.any(Array), expect.objectContaining({ timeout: 500, cancelSignal: signal }))
    await assertWechatDevtoolsHost(target(), { platform: 'win32', timeout: 60_000 })
    expect(execute).toHaveBeenLastCalledWith('powershell.exe', expect.any(Array), expect.objectContaining({ timeout: 30_000 }))
    const controller = new AbortController()
    controller.abort(new Error('inspection cancelled'))
    await expect(assertWechatDevtoolsHost(target(), { platform: 'win32', signal: controller.signal })).rejects.toThrow('inspection cancelled')
    expect(execute).toHaveBeenCalledTimes(3)
  })

  it('preserves Unicode Windows installation paths for host and listener checks', async () => {
    const selected = { ...target(), cliPath: 'C:\\工具\\WeChat\\cli.bat', appPath: 'C:\\工具\\WeChat\\resources\\app.asar' }
    execute.mockResolvedValue({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 123, ExecutablePath: 'C:\\工具\\WeChat\\wechatdevtools.exe' }]) })
    await assertWechatDevtoolsHost(selected, { platform: 'win32' })
    await assertWechatDevtoolsPort(selected, 22001, { platform: 'win32' })
    for (const [, args] of execute.mock.calls) {
      const script = args[3] as string
      expect(script.indexOf('[Console]::OutputEncoding=')).toBe(0)
      expect(script.indexOf('UTF8Encoding')).toBeLessThan(script.indexOf('Get-CimInstance'))
    }
    execute.mockResolvedValue({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 124, ExecutablePath: 'C:\\另一工具\\WeChat\\wechatdevtools.exe' }]) })
    await expect(assertWechatDevtoolsHost(selected, { platform: 'win32' })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
  })

  it('enumerates localized Windows DevTools process names through the shared inventory', async () => {
    const pathname = 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe'
    const started = '2026-12-05T10:22:09.2866930Z'
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 123, ExecutablePath: pathname, Started: started }]) })
    await expect(listWindowsWechatDevtoolsProcesses({ platform: 'win32' })).resolves.toEqual([{ pid: 123, executable: pathname, started }])
    const script = execute.mock.calls[0]![1]![3] as string
    expect(script).toContain('Name=\'wechatdevtools.exe\'')
    expect(script).toContain('Name=\'wechatwebdevtools.exe\'')
    expect(script).toContain('Name=\'微信开发者工具.exe\'')
    expect(script.startsWith('[Console]::OutputEncoding=')).toBe(true)
    expect(script).toContain('CreationDate.ToUniversalTime().ToString(\'o\')')
  })

  it('rejects a non-string Windows started time but accepts a process row without one', async () => {
    execute.mockResolvedValueOnce({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 123, ExecutablePath: 'C:\\Tencent\\wechatdevtools.exe', Started: null }]) })
    await expect(listWindowsWechatDevtoolsProcesses({ platform: 'win32' })).rejects.toMatchObject({
      code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH',
      message: 'Windows could not read a complete DevTools process identity.',
    })

    execute.mockResolvedValueOnce({ exitCode: 0, stdout: JSON.stringify([{ ProcessId: 123, ExecutablePath: 'C:\\Tencent\\wechatdevtools.exe' }]) })
    await expect(listWindowsWechatDevtoolsProcesses({ platform: 'win32' })).resolves.toEqual([{ pid: 123, executable: 'C:\\Tencent\\wechatdevtools.exe' }])
  })

  it('classifies localized Windows executables against the selected installation', () => {
    const selected = { ...target(), cliPath: 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat', appPath: 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\resources\\app.asar' }
    expect(isWechatDevtoolsTargetExecutable(selected, 'c:\\program files (x86)\\tencent\\微信web开发者工具\\微信开发者工具.exe', 'win32')).toBe(true)
    expect(isWechatDevtoolsTargetExecutable(selected, 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具2\\微信开发者工具.exe', 'win32')).toBe(false)
  })

  it.each([0, -1, Number.NaN])('rejects an invalid inspection budget %s before launching a process', async (timeout) => {
    await expect(assertWechatDevtoolsHost(target(), { platform: 'win32', timeout })).rejects.toMatchObject({
      code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH',
      cause: { name: 'RangeError', message: 'DevTools inspection timeout must be positive.' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('reads the Linux executable from procfs instead of treating a short comm name as its path', async () => {
    const installation = path.posix.join(root.replaceAll('\\', '/'), 'selected')
    const selected = { ...target(), cliPath: `${installation}/cli`, appPath: `${installation}/resources/app.asar` }
    execute.mockImplementation(async command => command === 'lsof'
      ? { exitCode: 0, stdout: `p${process.pid}\n` }
      : { exitCode: 0, stdout: 'wechatdevtools' })
    const readLink = vi.spyOn(fs, 'readlink').mockResolvedValue(`${installation}/wechatdevtools`)
    await assertWechatDevtoolsPort(selected, 22001, { platform: 'linux' })
    expect(readLink).toHaveBeenCalledWith(`/proc/${process.pid}/exe`)
    expect(execute.mock.calls.map(([command]) => command)).toEqual(['lsof'])
    readLink.mockResolvedValueOnce(path.posix.join(root.replaceAll('\\', '/'), 'other', 'wechatdevtools'))
    await expect(assertWechatDevtoolsPort(selected, 22001, { platform: 'linux' })).rejects.toMatchObject({ code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
  })
})
