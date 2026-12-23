import type { McpServer } from '@modelcontextprotocol/server'

import { Buffer } from 'node:buffer'

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'

import { tmpdir } from 'node:os'

import path from 'node:path'

import { closeSharedMiniProgram } from '@weapp-vite/devtools-runtime'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { registerRuntimeTools, RuntimeSessionManager } from '@/server/runtime'

type ToolHandler = (input: Record<string, unknown>) => Promise<unknown>

let workspaceRoot: string

let demoProjectPath: string

beforeAll(async () => {
  workspaceRoot = await mkdtemp(path.join(tmpdir(), 'mcp-runtime-tools-'))

  demoProjectPath = path.resolve(workspaceRoot, 'apps/demo')

  await mkdir(demoProjectPath, { recursive: true })
})

afterAll(async () => {
  await rm(workspaceRoot, { recursive: true, force: true })
})

const mocks = vi.hoisted(() => {
  return {
    acquireSharedMiniProgram: vi.fn(),
  }
})

function createRuntimeToolRegistry() {
  const tools = new Map<string, ToolHandler>()

  const server = {
    registerTool: vi.fn((name: string, _definition: unknown, handler: ToolHandler) => {
      tools.set(name, handler)
    }),
  }

  registerRuntimeTools(server as unknown as McpServer, {
    runtimeHooks: {
      connectMiniProgram: mocks.acquireSharedMiniProgram,
    },
    workspaceRoot,
  })

  return {
    server,
    tools,
  }
}

function getTool(tools: Map<string, ToolHandler>, name: string) {
  const tool = tools.get(name)

  if (!tool) {
    throw new Error(`missing tool ${name}`)
  }

  return tool
}

function readStructuredResult(result: unknown) {
  return (result as { structuredContent: { result: unknown } }).structuredContent.result
}

type ElementFixture = Record<string, any>

function createElement(overrides: Record<string, unknown> = {}): ElementFixture {
  return {
    tagName: 'view',
    text: vi.fn(async () => 'hello'),
    value: vi.fn(async () => ''),
    size: vi.fn(async () => ({ width: 100, height: 20 })),
    offset: vi.fn(async () => ({ left: 10, top: 12 })),
    tap: vi.fn(async () => {
    }),
    input: vi.fn(async () => {
    }),
    callMethod: vi.fn(async (method: string, ...args: unknown[]) => ({ args, method })),
    ...overrides,
  }
}

function createMiniProgram() {
  const listeners = new Map<string, (payload: unknown) => void>()

  const page = {
    path: 'pages/index/index',
    query: { id: '1' },
    waitFor: vi.fn(async () => {
    }),
    data: vi.fn(async () => ({ title: 'home' })),
    setData: vi.fn(async () => {
    }),
    size: vi.fn(async () => ({ width: 390, height: 844 })),
    scrollTop: vi.fn(async () => 0),
    $: vi.fn(async (): Promise<ElementFixture | null> => createElement()),
    $$: vi.fn(async (): Promise<ElementFixture[]> => [createElement(), createElement()]),
    callMethod: vi.fn(async (method: string, ...args: unknown[]) => ({ args, method })),
    getElementByXpath: vi.fn(async (): Promise<ElementFixture | null> => createElement({ tagName: 'button' })),
    getElementsByXpath: vi.fn(async (): Promise<ElementFixture[]> => [
      createElement({ tagName: 'button' }),
      createElement({ tagName: 'button' }),
    ]),
  }

  const miniProgram = {
    on: vi.fn((name: string, handler: (payload: unknown) => void) => {
      listeners.set(name, handler)
    }),
    off: vi.fn((name: string) => {
      listeners.delete(name)
    }),
    currentPage: vi.fn(async () => page),
    systemInfo: vi.fn(async () => ({ platform: 'devtools' })),
    pageStack: vi.fn(async () => [page]),
    navigateTo: vi.fn(async () => page),
    redirectTo: vi.fn(async () => page),
    reLaunch: vi.fn(async () => page),
    switchTab: vi.fn(async () => page),
    navigateBack: vi.fn(async () => page),
    screenshot: vi.fn(async () => Buffer.from('png').toString('base64')),
    callWxMethod: vi.fn(async () => ({ ok: true })),
    close: vi.fn(async () => {
    }),
    disconnect: vi.fn(),
  }

  return {
    listeners,
    miniProgram,
    page,
  }
}

beforeEach(async () => {
  await closeSharedMiniProgram(demoProjectPath)

  vi.clearAllMocks()
})

describe('runtime MCP tools', () => {
  it('registers DevTools runtime tools', () => {
    const { tools } = createRuntimeToolRegistry()

    expect([...tools.keys()]).toEqual(expect.arrayContaining([
      'weapp_devtools_connect',
      'weapp_devtools_active_page',
      'weapp_devtools_route',
      'weapp_devtools_capture',
      'weapp_devtools_console',
      'weapp_runtime_find_node',
      'weapp_runtime_find_node_by_xpath',
      'weapp_runtime_find_nodes_by_xpath',
      'weapp_runtime_update_page_state',
      'weapp_runtime_tap_node',
      'weapp_runtime_node_markup',
      'weapp_runtime_measure_node',
    ]))
  })

  it('ensures connection and keeps captured logs available', async () => {
    const fixture = createMiniProgram()

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_devtools_connect')({
      projectPath: 'apps/demo',
    })

    expect(readStructuredResult(result)).toMatchObject({
      connected: true,
      projectPath: 'apps/demo',
      currentPage: {
        path: 'pages/index/index',
      },
    })

    expect(mocks.acquireSharedMiniProgram).toHaveBeenCalledWith(expect.objectContaining({
      preserveProjectRoot: true,
      projectPath: demoProjectPath,
      sharedSession: true,
    }))

    fixture.listeners.get('console')?.({
      type: 'log',
      args: [{ value: 'runtime-ready' }],
    })

    const logsResult = await getTool(tools, 'weapp_devtools_console')({ clear: true })

    expect(readStructuredResult(logsResult)).toMatchObject({
      count: 1,
      logs: [
        {
          level: 'log',
          message: 'runtime-ready',
        },
      ],
    })

    const clearedResult = await getTool(tools, 'weapp_devtools_console')({})

    expect(readStructuredResult(clearedResult)).toMatchObject({
      count: 0,
    })
  })

  it('allows explicitly disabling real project root preservation for runtime connections', async () => {
    const fixture = createMiniProgram()

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    await getTool(tools, 'weapp_devtools_connect')({
      preserveProjectRoot: false,
      projectPath: 'apps/demo',
    })

    expect(mocks.acquireSharedMiniProgram).toHaveBeenCalledWith(expect.objectContaining({
      preserveProjectRoot: false,
      projectPath: demoProjectPath,
      sharedSession: true,
    }))
  })

  it('supports indexed selectors and inner selectors for element taps', async () => {
    const fixture = createMiniProgram()

    const inner = createElement()

    const parents = [
      createElement(),
      createElement({
        $: vi.fn(async () => inner),
      }),
    ]

    fixture.page.$$.mockResolvedValue(parents)

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_runtime_tap_node')({
      projectPath: 'apps/demo',
      selector: '.item[index=1]',
      innerSelector: '.button',
      waitMs: 10,
    })

    expect(readStructuredResult(result)).toMatchObject({
      selector: '.item[index=1]',
      innerSelector: '.button',
      waitedMs: 10,
    })

    expect(inner.tap).toHaveBeenCalledTimes(1)

    expect(fixture.page.$$).toHaveBeenCalledWith('.item', { fallback: false })

    expect(fixture.page.waitFor).toHaveBeenCalledWith(10)
  })

  it('queries page elements by XPath', async () => {
    const fixture = createMiniProgram()

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const xpath = '//button[@id="save"]'

    const singleResult = await getTool(tools, 'weapp_runtime_find_node_by_xpath')({
      projectPath: 'apps/demo',
      xpath,
    })

    const multipleResult = await getTool(tools, 'weapp_runtime_find_nodes_by_xpath')({
      projectPath: 'apps/demo',
      xpath: '//button',
    })

    expect(fixture.page.getElementByXpath).toHaveBeenCalledWith(xpath)

    expect(readStructuredResult(singleResult)).toMatchObject({
      xpath,
      tagName: 'button',
    })

    expect(fixture.page.getElementsByXpath).toHaveBeenCalledWith('//button')

    expect(readStructuredResult(multipleResult)).toMatchObject({
      xpath: '//button',
      count: 2,
    })
  })

  it('sets page data and can verify the updated page data', async () => {
    const fixture = createMiniProgram()

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_runtime_update_page_state')({
      projectPath: 'apps/demo',
      data: {
        title: 'updated',
      },
      verify: true,
    })

    expect(fixture.page.setData).toHaveBeenCalledWith({
      title: 'updated',
    })

    expect(readStructuredResult(result)).toMatchObject({
      keys: ['title'],
      data: {
        title: 'home',
      },
    })
  })

  it('reuses the cached page when currentPage hits a recoverable protocol timeout', async () => {
    const fixture = createMiniProgram()

    const timeoutError = Object.assign(
      new Error('DevTools did not respond to protocol method App.callFunction within 8000ms'),
      {
        code: 'DEVTOOLS_PROTOCOL_TIMEOUT',
        method: 'App.callFunction',
      },
    )

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    await getTool(tools, 'weapp_devtools_active_page')({
      projectPath: 'apps/demo',
    })

    fixture.miniProgram.currentPage.mockRejectedValueOnce(timeoutError)

    const result = await getTool(tools, 'weapp_runtime_wait')({
      projectPath: 'apps/demo',
      milliseconds: 20,
    })

    expect(readStructuredResult(result)).toMatchObject({
      waitedMs: 20,
    })

    expect(fixture.page.waitFor).toHaveBeenCalledWith(20)

    expect(fixture.miniProgram.currentPage).toHaveBeenCalledTimes(2)
  })

  it('keeps the shared session alive after an expected runtime tool error', async () => {
    const fixture = createMiniProgram()

    const timeoutError = Object.assign(
      new Error('DevTools did not respond to protocol method App.callFunction within 8000ms'),
      {
        code: 'DEVTOOLS_PROTOCOL_TIMEOUT',
        method: 'App.callFunction',
      },
    )

    fixture.page.$.mockResolvedValueOnce(null)

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const missingNode = await getTool(tools, 'weapp_runtime_find_node')({
      projectPath: 'apps/demo',
      selector: '#missing',
    })

    fixture.miniProgram.currentPage.mockRejectedValueOnce(timeoutError)

    const waitResult = await getTool(tools, 'weapp_runtime_wait')({
      projectPath: 'apps/demo',
      milliseconds: 20,
    })

    expect((missingNode as { isError?: boolean }).isError).toBe(true)

    expect(readStructuredResult(waitResult)).toMatchObject({
      waitedMs: 20,
    })

    expect(fixture.page.waitFor).toHaveBeenCalledWith(20)
  })

  it('uses inner WXML for summaries and only probes outer WXML for explicit markup requests', async () => {
    const fixture = createMiniProgram()

    const element = createElement({
      outerWxml: vi.fn(async () => {
        throw new Error('outer WXML unavailable')
      }),
      wxml: vi.fn(async () => '<view id="child">fallback</view>'),
    })

    fixture.page.$.mockResolvedValue(element)

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_runtime_find_node')({
      projectPath: 'apps/demo',
      selector: '#root',
      withWxml: true,
    })

    expect(readStructuredResult(result)).toMatchObject({
      outerWxml: null,
      wxml: '<view id="child">fallback</view>',
      wxmlType: 'wxml',
    })

    expect(element.outerWxml).not.toHaveBeenCalled()

    const markupResult = await getTool(tools, 'weapp_runtime_node_markup')({
      projectPath: 'apps/demo',
      selector: '#root',
      outer: true,
    })

    expect(readStructuredResult(markupResult)).toMatchObject({
      type: 'wxml-fallback',
      wxml: '<view id="child">fallback</view>',
    })

    expect(element.outerWxml).toHaveBeenCalledTimes(1)
  })

  it('retries DevTools capture after a screenshot protocol timeout', async () => {
    const fixture = createMiniProgram()

    const timeoutError = Object.assign(
      new Error('DevTools did not respond to protocol method App.captureScreenshot within 60000ms'),
      {
        code: 'DEVTOOLS_PROTOCOL_TIMEOUT',
        method: 'App.captureScreenshot',
      },
    )

    fixture.miniProgram.screenshot
      .mockRejectedValueOnce(timeoutError)
      .mockResolvedValueOnce(Buffer.from('png').toString('base64'))

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_devtools_capture')({
      projectPath: 'apps/demo',
      timeout: 60_000,
    }) as {
      content: Array<{ type: string, text?: string, data?: string, mimeType?: string }>
      structuredContent: { result: Record<string, unknown> }
    }

    expect(readStructuredResult(result)).toMatchObject({
      base64: Buffer.from('png').toString('base64'),
      bytes: 3,
      mimeType: 'image/png',
    })
    expect(result.content).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'image',
        data: Buffer.from('png').toString('base64'),
        mimeType: 'image/png',
      }),
    ]))
    expect(result.content.find(item => item.type === 'text')?.text).not.toContain(Buffer.from('png').toString('base64'))

    expect(fixture.miniProgram.screenshot).toHaveBeenCalledTimes(2)

    expect(fixture.miniProgram.screenshot).toHaveBeenCalledWith({ timeout: 60_000 })

    expect(fixture.miniProgram.currentPage).toHaveBeenCalled()
  })

  it('writes screenshot to outputPath while also returning standard image content block', async () => {
    const fixture = createMiniProgram()
    const payload = Buffer.from('png-file')
    fixture.miniProgram.screenshot.mockResolvedValueOnce(`data:image/png;base64,${payload.toString('base64')}`)
    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const outputPath = path.resolve(workspaceRoot, '.tmp/capture.png')
    await mkdir(path.dirname(outputPath), { recursive: true })
    await writeFile(outputPath, 'previous screenshot')

    const { tools } = createRuntimeToolRegistry()
    const result = await getTool(tools, 'weapp_devtools_capture')({
      projectPath: 'apps/demo',
      outputPath: '.tmp/capture.png',
    }) as {
      content: Array<{ type: string, text?: string, data?: string, mimeType?: string }>
      structuredContent: { result: { path: string, bytes: number, mimeType: string } }
    }

    expect(result.structuredContent.result).toEqual({
      path: outputPath,
      bytes: payload.byteLength,
      mimeType: 'image/png',
    })
    expect(result.content).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'image',
        data: payload.toString('base64'),
        mimeType: 'image/png',
      }),
    ]))
    expect(await readFile(outputPath)).toEqual(payload)
  })

  it('invokes page and component methods through automator callMethod', async () => {
    const fixture = createMiniProgram()

    const element = createElement({
      callMethod: vi.fn(async (method: string, ...args: unknown[]) => ({ args, method })),
    })

    fixture.page.$.mockResolvedValue(element)

    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)

    const { tools } = createRuntimeToolRegistry()

    const pageResult = await getTool(tools, 'weapp_runtime_invoke_page')({
      projectPath: 'apps/demo',
      method: 'markPage',
      args: ['page-arg'],
    })

    const componentResult = await getTool(tools, 'weapp_runtime_invoke_component')({
      projectPath: 'apps/demo',
      selector: '#probe',
      method: 'markComponent',
      args: ['component-arg'],
    })

    expect(fixture.page.callMethod).toHaveBeenCalledWith('markPage', 'page-arg')

    expect(element.callMethod).toHaveBeenCalledWith('markComponent', 'component-arg')

    expect(readStructuredResult(pageResult)).toMatchObject({
      result: {
        args: ['page-arg'],
        method: 'markPage',
      },
    })

    expect(readStructuredResult(componentResult)).toMatchObject({
      result: {
        args: ['component-arg'],
        method: 'markComponent',
      },
    })
  })

  it('preserves the selected component receiver after updating its state', async () => {
    const fixture = createMiniProgram()
    const other = createElement({ state: { label: 'other', calls: 0 } })
    const element = createElement({
      state: { label: 'initial', calls: 0 },
      setData: vi.fn(function (this: ElementFixture, patch: Record<string, unknown>) {
        expect(this).toBe(element)
        Object.assign(this.state, patch)
      }),
      callMethod: vi.fn(function (this: ElementFixture, method: string, value: string) {
        expect(this).toBe(element)
        const previous = this.state.label
        this.state.calls += 1
        this.setData({ label: value })
        return { method, previous, label: this.state.label }
      }),
    })
    fixture.page.$.mockImplementation(async (...args: unknown[]) => args[0] === '#probe' ? element : other)
    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)
    const { tools } = createRuntimeToolRegistry()

    await getTool(tools, 'weapp_runtime_update_component_state')({
      projectPath: 'apps/demo',
      selector: '#probe',
      data: { label: 'set-by-mcp' },
    })
    const result = await getTool(tools, 'weapp_runtime_invoke_component')({
      projectPath: 'apps/demo',
      selector: '#probe',
      method: 'mark',
      args: ['component-method'],
    })

    expect(readStructuredResult(result)).toMatchObject({
      result: { method: 'mark', previous: 'set-by-mcp', label: 'component-method' },
    })
    expect(element.state).toEqual({ label: 'component-method', calls: 1 })
    expect(other.state).toEqual({ label: 'other', calls: 0 })
    expect(element.callMethod).toHaveBeenCalledExactlyOnceWith('mark', 'component-method')
    expect(fixture.page.$).toHaveBeenNthCalledWith(1, '#probe', { fallback: false })
    expect(fixture.page.$).toHaveBeenNthCalledWith(2, '#probe', { fallback: false })
    expect(fixture.page.callMethod).not.toHaveBeenCalled()
  })

  it.each(['sync', 'async'] as const)('does not retry a component method after a %s failure with side effects', async (failureMode) => {
    const fixture = createMiniProgram()
    const failure = new Error('component-method-failed')
    const element = createElement({
      attempts: 0,
      callMethod: vi.fn(function (this: ElementFixture) {
        expect(this).toBe(element)
        this.attempts += 1
        if (failureMode === 'async') {
          return Promise.reject(failure)
        }
        throw failure
      }),
    })
    fixture.page.$.mockResolvedValue(element)
    mocks.acquireSharedMiniProgram.mockResolvedValue(fixture.miniProgram)
    const { tools } = createRuntimeToolRegistry()

    const result = await getTool(tools, 'weapp_runtime_invoke_component')({
      projectPath: 'apps/demo',
      selector: '#probe',
      method: 'failOnce',
      args: ['component-method'],
    })

    expect(result).toMatchObject({ isError: true, content: [{ type: 'text', text: 'component-method-failed' }] })
    expect(element.attempts).toBe(1)
    expect(element.callMethod).toHaveBeenCalledExactlyOnceWith('failOnce', 'component-method')
    expect(fixture.page.$).toHaveBeenCalledExactlyOnceWith('#probe', { fallback: false })
    expect(fixture.page.callMethod).not.toHaveBeenCalled()
    expect(fixture.miniProgram.reLaunch).not.toHaveBeenCalled()
  })
})

it('keeps MCP manager ownership and page state separate for installations of one project', async () => {
  const stable = createMiniProgram()
  const rc = createMiniProgram()
  const manager = new RuntimeSessionManager(workspaceRoot, {
    resolveSessionOptions: async input => ({ ...input, installationId: input.cliPath }),
    connectMiniProgram: vi.fn().mockImplementation(async input => input.cliPath === 'stable-cli' ? stable.miniProgram : rc.miniProgram),
  })
  const stableInput = { projectPath: demoProjectPath, cliPath: 'stable-cli' }
  const rcInput = { projectPath: demoProjectPath, cliPath: 'rc-cli' }
  try {
    await manager.withPage(stableInput, async page => expect(page).toBe(stable.page))
    await manager.withPage(rcInput, async page => expect(page).toBe(rc.page))
    await manager.close(stableInput)
    expect(stable.miniProgram.disconnect).toHaveBeenCalledExactlyOnceWith()
    expect(rc.miniProgram.disconnect).not.toHaveBeenCalled()
    await manager.withPage(rcInput, async page => expect(page).toBe(rc.page))
  }
  finally {
    await manager.dispose()
  }
  expect(rc.miniProgram.disconnect).toHaveBeenCalledExactlyOnceWith()
})

it('resolves symbolic channel selections separately before sharing canonical sessions', async () => {
  const stable = createMiniProgram()
  const nightly = createMiniProgram()
  const resolveSessionOptions = vi.fn(async input => ({ ...input, cliPath: `${input.devtoolsChannel}-cli`, installationId: input.devtoolsChannel }))
  const manager = new RuntimeSessionManager(workspaceRoot, {
    resolveSessionOptions,
    connectMiniProgram: vi.fn().mockImplementation(async input => input.cliPath === 'stable-cli' ? stable.miniProgram : nightly.miniProgram),
  })
  const stableInput = { projectPath: demoProjectPath, devtoolsChannel: 'stable' as const }
  const nightlyInput = { projectPath: demoProjectPath, devtoolsChannel: 'nightly' as const }
  try {
    await manager.withPage(stableInput, async page => expect(page).toBe(stable.page))
    await manager.withPage(nightlyInput, async page => expect(page).toBe(nightly.page))
    await manager.close(stableInput)
    expect(stable.miniProgram.disconnect).toHaveBeenCalledExactlyOnceWith()
    expect(nightly.miniProgram.disconnect).not.toHaveBeenCalled()
    await manager.withPage(nightlyInput, async page => expect(page).toBe(nightly.page))
  }
  finally {
    await manager.dispose()
  }
  expect(nightly.miniProgram.disconnect).toHaveBeenCalledExactlyOnceWith()
})

it('retains owned MCP sessions for retry when async disconnection fails', async () => {
  const fixture = createMiniProgram()
  const manager = new RuntimeSessionManager(workspaceRoot, {
    connectMiniProgram: vi.fn().mockResolvedValue(fixture.miniProgram),
  })
  const input = { projectPath: demoProjectPath, installationId: 'async-cleanup' }
  await manager.withPage(input, async page => expect(page).toBe(fixture.page))
  const failure = new Error('socket close unconfirmed')
  fixture.miniProgram.disconnect.mockRejectedValueOnce(failure)

  await expect(manager.dispose()).rejects.toMatchObject({ errors: [failure] })
  await manager.dispose()
  expect(fixture.miniProgram.disconnect).toHaveBeenCalledTimes(2)
  await manager.dispose()
  expect(fixture.miniProgram.disconnect).toHaveBeenCalledTimes(2)
})
