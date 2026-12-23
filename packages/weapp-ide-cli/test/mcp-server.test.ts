import type { z } from 'zod'
import { Buffer } from 'node:buffer'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { registerWeappIdeMcpTools } from '../src/mcp/server'

interface RegisteredTool {
  handler: (input: any) => Promise<any>
  options: Record<string, unknown>
}

function createMockServer() {
  const tools = new Map<string, RegisteredTool>()

  return {
    registerTool(name: string, options: Record<string, unknown>, handler: RegisteredTool['handler']) {
      tools.set(name, { handler, options })
    },
    tools,
  }
}

describe('weapp-ide-cli mcp server', () => {
  it('rejects ports outside the TCP range in its published tool schema', () => {
    const server = createMockServer()
    registerWeappIdeMcpTools(server as any, { runtimeHooks: { withMiniProgram: vi.fn() }, workspaceRoot: '/workspace' })
    const schema = server.tools.get('weapp_devtools_connect')!.options.inputSchema as z.ZodType
    expect(schema.safeParse({ projectPath: 'project', port: 65536 }).success).toBe(false)
    expect(schema.safeParse({ projectPath: 'project', port: 65535 }).success).toBe(true)
  })

  it('registers DevTools runtime tools for AI clients', () => {
    const server = createMockServer()

    registerWeappIdeMcpTools(server as any, {
      runtimeHooks: {
        withMiniProgram: vi.fn(),
      },
      workspaceRoot: '/workspace',
    })

    expect([...server.tools.keys()]).toEqual(expect.arrayContaining([
      'weapp_devtools_connect',
      'weapp_devtools_active_page',
      'weapp_devtools_page_stack',
      'weapp_devtools_capture',
      'weapp_runtime_find_node',
      'weapp_runtime_find_nodes',
      'weapp_runtime_tap_node',
      'weapp_runtime_input_node',
    ]))
    for (const [name, tool] of server.tools) {
      expect(tool.options.annotations, `missing annotations on ${name}`).toBeDefined()
      expect(tool.options.outputSchema, `missing outputSchema on ${name}`).toBeDefined()
    }
    expect(server.tools.get('weapp_devtools_active_page')?.options.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    })
    expect(server.tools.get('weapp_devtools_host_api')?.options.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true,
    })
    expect(server.tools.get('weapp_devtools_capture')?.options.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    })
  })

  it('returns standard image content blocks from weapp_devtools_capture', async () => {
    const server = createMockServer()
    const base64 = Buffer.from('png-data').toString('base64')
    const withMiniProgram = vi.fn(async (_options, runner) => await runner({
      screenshot: vi.fn(async () => `data:image/png;base64,${base64}`),
    }))

    registerWeappIdeMcpTools(server as any, {
      runtimeHooks: { withMiniProgram },
      workspaceRoot: '/workspace',
    })

    const result = await server.tools.get('weapp_devtools_capture')!.handler({
      projectPath: 'dist/dev/mp-weixin',
    })

    expect(result.content).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'image',
        data: base64,
        mimeType: 'image/png',
      }),
    ]))
    expect(result.structuredContent.result).toMatchObject({
      base64,
      bytes: 8,
      mimeType: 'image/png',
    })
  })

  it('returns tool error when DevTools screenshot returns no data', async () => {
    const server = createMockServer()
    const withMiniProgram = vi.fn(async (_options, runner) => await runner({
      screenshot: vi.fn(async () => undefined),
    }))

    registerWeappIdeMcpTools(server as any, {
      runtimeHooks: { withMiniProgram },
      workspaceRoot: '/workspace',
    })

    const result = await server.tools.get('weapp_devtools_capture')!.handler({
      projectPath: 'dist/dev/mp-weixin',
    })

    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toContain('no data')
  })

  it('declares external access when forwarding arbitrary wx methods', async () => {
    const server = createMockServer()
    const callWxMethod = vi.fn(async () => ({ statusCode: 200 }))
    registerWeappIdeMcpTools(server as any, {
      runtimeHooks: { withMiniProgram: async (_options, runner) => await runner({ callWxMethod } as any) },
    })
    const tool = server.tools.get('weapp_devtools_host_api')!
    const args = [{ url: 'https://example.invalid', method: 'POST' }]
    const input = { projectPath: 'fixture', method: 'request', args }
    expect((tool.options.inputSchema as z.ZodType).safeParse(input).success).toBe(true)
    const result = await tool.handler(input)
    expect(result.isError).not.toBe(true)
    expect(callWxMethod).toHaveBeenCalledWith('request', ...args)
    expect(tool.options.annotations).toMatchObject({ openWorldHint: true })
  })

  it('declares destructive updates when a screenshot replaces an existing output file', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'weapp-ide-mcp-capture-'))
    try {
      const outputPath = path.join(root, 'capture.png')
      const payload = Buffer.from('new screenshot')
      await writeFile(outputPath, 'previous screenshot')
      const server = createMockServer()
      registerWeappIdeMcpTools(server as any, {
        workspaceRoot: root,
        runtimeHooks: { withMiniProgram: async (_options, runner) => await runner({
          screenshot: async () => payload,
        } as any) },
      })
      const tool = server.tools.get('weapp_devtools_capture')!
      const result = await tool.handler({ projectPath: 'fixture', outputPath: 'capture.png' })
      expect(result.isError).not.toBe(true)
      expect(await readFile(outputPath)).toEqual(payload)
      expect(result.structuredContent.result).toMatchObject({ path: outputPath, bytes: payload.byteLength })
      expect(result.content).toContainEqual({ type: 'image', data: payload.toString('base64'), mimeType: 'image/png' })
      expect(tool.options.annotations).toMatchObject({ destructiveHint: true })
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('forwards validated channel and version selection to the runtime hook', async () => {
    const server = createMockServer()
    const withMiniProgram = vi.fn(async (_input, run) => run({
      currentPage: async () => ({ path: 'pages/index/index' }),
      systemInfo: async () => ({}),
    }))
    registerWeappIdeMcpTools(server as any, { runtimeHooks: { withMiniProgram }, workspaceRoot: '/workspace' })
    const tool = server.tools.get('weapp_devtools_connect')!
    const schema = tool.options.inputSchema as z.ZodType
    expect(schema.safeParse({ projectPath: 'fixture', devtoolsChannel: 'beta' }).success).toBe(false)
    await tool.handler({ projectPath: 'fixture', devtoolsChannel: 'nightly', devtoolsVersion: '2.02.2608080' })
    expect(withMiniProgram).toHaveBeenCalledWith(expect.objectContaining({ devtoolsChannel: 'nightly', devtoolsVersion: '2.02.2608080' }), expect.any(Function))
  })

  it('reads element snapshots through the current DevTools page', async () => {
    const server = createMockServer()
    const element = {
      attribute: vi.fn(async (name: string) => `attr:${name}`),
      offset: vi.fn(async () => ({ left: 1, top: 2 })),
      outerWxml: vi.fn(async () => '<button id="save">保存</button>'),
      size: vi.fn(async () => ({ height: 44, width: 88 })),
      style: vi.fn(async (name: string) => `style:${name}`),
      tagName: 'button',
      text: vi.fn(async () => '保存'),
      value: vi.fn(async () => undefined),
      wxml: vi.fn(async () => '保存'),
    }
    const page = {
      $: vi.fn(async () => element),
      path: 'pages/index/index',
      query: {},
    }
    const withMiniProgram = vi.fn(async (_options, runner) => await runner({
      currentPage: vi.fn(async () => page),
    }))

    registerWeappIdeMcpTools(server as any, {
      runtimeHooks: {
        withMiniProgram,
      },
      workspaceRoot: '/workspace',
    })

    const result = await server.tools.get('weapp_runtime_find_node')!.handler({
      attributes: ['id'],
      projectPath: 'dist/dev/mp-weixin',
      selector: '#save',
      styles: ['display'],
    })

    expect(withMiniProgram).toHaveBeenCalledWith(expect.objectContaining({
      projectPath: path.resolve('/workspace', 'dist/dev/mp-weixin'),
      sharedSession: true,
    }), expect.any(Function))
    expect(page.$).toHaveBeenCalledWith('#save')
    expect(result.structuredContent.result).toMatchObject({
      attributes: {
        id: 'attr:id',
      },
      offset: {
        left: 1,
        top: 2,
      },
      outerWxml: '<button id="save">保存</button>',
      selector: '#save',
      styles: {
        display: 'style:display',
      },
      tagName: 'button',
      text: '保存',
    })
  })
})
