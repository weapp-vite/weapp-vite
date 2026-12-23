import type { McpServer } from '@modelcontextprotocol/server'
import type { AutomatorSessionOptions, MiniProgramElement, MiniProgramLike, MiniProgramPage } from '../cli/automator-session'
import type { WechatDevtoolsSelectionOptions } from '../devtoolsTarget'
import { Buffer } from 'node:buffer'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { z } from 'zod'
import { readElementSnapshot, toSerializableValue } from './shared'

const toolResultOutputSchema = z.object({
  result: z.unknown(),
})

const READ_ONLY_TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

const IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

const MUTATING_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

const DESTRUCTIVE_OPEN_WORLD_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const

interface ToolRegistrar {
  registerTool: McpServer['registerTool']
}

export interface WeappIdeMcpRuntimeHooks {
  withMiniProgram: <T>(options: AutomatorSessionOptions, runner: (miniProgram: MiniProgramLike) => Promise<T>) => Promise<T>
}

export interface WeappIdeMcpServerOptions {
  runtimeHooks: WeappIdeMcpRuntimeHooks
  workspaceRoot?: string
}

export interface WeappIdeMcpServerHandle {
  close: () => Promise<void>
}

interface ConnectionInput extends WechatDevtoolsSelectionOptions {
  cliPath?: string
  projectPath: string
  timeout?: number
  port?: number
  preferOpenedSession?: boolean
  sessionId?: string
}

function createResolvedProjectPath(workspaceRoot: string | undefined, projectPath: string) {
  return path.isAbsolute(projectPath)
    ? path.normalize(projectPath)
    : path.resolve(workspaceRoot ?? process.cwd(), projectPath)
}

function createResolvedOutputPath(workspaceRoot: string | undefined, outputPath: string) {
  return path.isAbsolute(outputPath)
    ? path.normalize(outputPath)
    : path.resolve(workspaceRoot ?? process.cwd(), outputPath)
}

async function withConnectedMiniProgram<T>(
  runtimeHooks: WeappIdeMcpRuntimeHooks,
  workspaceRoot: string | undefined,
  input: ConnectionInput,
  runner: (miniProgram: MiniProgramLike) => Promise<T>,
): Promise<T> {
  return await runtimeHooks.withMiniProgram({
    cliPath: input.cliPath,
    devtoolsChannel: input.devtoolsChannel,
    devtoolsVersion: input.devtoolsVersion,
    requireOfficialLatest: input.requireOfficialLatest,
    preferOpenedSession: input.preferOpenedSession,
    port: input.port,
    projectPath: createResolvedProjectPath(workspaceRoot, input.projectPath),
    sessionId: input.sessionId,
    sharedSession: true,
    timeout: input.timeout,
  }, runner)
}

async function withConnectedPage(
  runtimeHooks: WeappIdeMcpRuntimeHooks,
  workspaceRoot: string | undefined,
  input: ConnectionInput,
  runner: (page: MiniProgramPage, miniProgram: MiniProgramLike) => Promise<unknown>,
) {
  return await withConnectedMiniProgram(runtimeHooks, workspaceRoot, input, async (miniProgram) => {
    const page = await miniProgram.currentPage()
    return await runner(page, miniProgram)
  })
}

function defineConnectionSchema() {
  return {
    cliPath: z.string().trim().min(1).optional().describe('指定微信开发者工具 CLI 安装路径'),
    devtoolsChannel: z.enum(['stable', 'rc', 'nightly']).optional(),
    devtoolsVersion: z.string().regex(/^\d+(?:\.\d+){2,}$/).optional(),
    requireOfficialLatest: z.boolean().optional(),
    projectPath: z.string().trim().min(1).describe('小程序项目路径，支持 workspaceRoot 相对路径'),
    timeout: z.number().int().positive().optional(),
    port: z.number().int().positive().max(65535).optional(),
    preferOpenedSession: z.boolean().optional(),
    sessionId: z.string().trim().min(1).optional(),
  }
}

function defineElementSchema() {
  return {
    ...defineConnectionSchema(),
    selector: z.string().trim().min(1),
  }
}

function definePageSchema() {
  return {
    ...defineConnectionSchema(),
    withData: z.boolean().optional(),
  }
}

export function registerWeappIdeMcpTools(server: ToolRegistrar, options: WeappIdeMcpServerOptions) {
  const workspaceRoot = options.workspaceRoot

  server.registerTool('weapp_devtools_connect', {
    title: 'Connect DevTools',
    description: '连接当前项目的微信开发者工具并返回页面信息。',
    inputSchema: z.object(defineConnectionSchema()),
    outputSchema: toolResultOutputSchema,
    annotations: IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedMiniProgram(options.runtimeHooks, workspaceRoot, input, async (miniProgram) => {
        const page = await miniProgram.currentPage().catch(() => null)
        const systemInfo = await miniProgram.systemInfo().catch(() => null)
        return {
          connected: true,
          currentPage: page ? { path: page.path, query: toSerializableValue(page.query) } : null,
          projectPath: input.projectPath,
          systemInfo: toSerializableValue(systemInfo),
        }
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_devtools_active_page', {
    title: 'Current Page',
    description: '读取当前页面路径、query、尺寸、滚动位置和页面 data。',
    inputSchema: z.object(definePageSchema()),
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedPage(options.runtimeHooks, workspaceRoot, input, async (page) => {
        const [size, scrollTop, data] = await Promise.all([
          page.size().catch(() => null),
          page.scrollTop().catch(() => null),
          input.withData ? page.data().catch(() => null) : Promise.resolve(undefined),
        ])
        return {
          data: toSerializableValue(data),
          path: page.path,
          query: toSerializableValue(page.query),
          scrollTop: toSerializableValue(scrollTop),
          size: toSerializableValue(size),
        }
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_devtools_page_stack', {
    title: 'Page Stack',
    description: '读取当前小程序页面栈。',
    inputSchema: z.object(defineConnectionSchema()),
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedMiniProgram(options.runtimeHooks, workspaceRoot, input, async (miniProgram) => {
        const stack = await miniProgram.pageStack()
        return stack.map((page: MiniProgramPage) => ({
          path: page.path,
          query: toSerializableValue(page.query),
        }))
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_runtime_find_node', {
    title: 'Find Node',
    description: '通过 selector 查找单个节点，并返回节点快照。',
    inputSchema: z.object({
      ...defineElementSchema(),
      attributes: z.array(z.string().trim().min(1)).optional(),
      styles: z.array(z.string().trim().min(1)).optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedPage(options.runtimeHooks, workspaceRoot, input, async (page) => {
        const element = await page.$(input.selector)
        if (!element) {
          throw new Error(`Element not found: ${input.selector}`)
        }
        return await readElementSnapshot(
          element as MiniProgramElement,
          input.selector,
          input.attributes ?? [],
          input.styles ?? [],
        )
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_runtime_find_nodes', {
    title: 'Find Nodes',
    description: '通过 selector 查找多个节点，并返回节点快照列表。',
    inputSchema: z.object({
      ...defineElementSchema(),
      limit: z.number().int().positive().max(100).optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedPage(options.runtimeHooks, workspaceRoot, input, async (page) => {
        const elements = await page.$$(input.selector)
        const limited = elements.slice(0, input.limit ?? elements.length)
        return await Promise.all(limited.map(async (element: MiniProgramElement) => await readElementSnapshot(
          element as MiniProgramElement,
          input.selector,
        )))
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_runtime_tap_node', {
    title: 'Tap Node',
    description: '点击指定节点。',
    inputSchema: z.object(defineElementSchema()),
    outputSchema: toolResultOutputSchema,
    annotations: MUTATING_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedPage(options.runtimeHooks, workspaceRoot, input, async (page) => {
        const element = await page.$(input.selector)
        if (!element) {
          throw new Error(`Element not found: ${input.selector}`)
        }
        await (element as MiniProgramElement).tap()
        return { tapped: true, selector: input.selector }
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_runtime_input_node', {
    title: 'Input Node',
    description: '向指定节点输入文本。',
    inputSchema: z.object({
      ...defineElementSchema(),
      value: z.string(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: MUTATING_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedPage(options.runtimeHooks, workspaceRoot, input, async (page) => {
        const element = await page.$(input.selector)
        if (!element) {
          throw new Error(`Element not found: ${input.selector}`)
        }
        const candidate = element as MiniProgramElement & { input?: (value: string) => Promise<void> }
        if (typeof candidate.input !== 'function') {
          throw new TypeError(`Element does not support input: ${input.selector}`)
        }
        await candidate.input(input.value)
        return { selector: input.selector, value: input.value, updated: true }
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_devtools_capture', {
    title: 'Capture Screenshot',
    description: '截取当前小程序视口并返回标准 image 内容块与 base64，支持保存到文件。',
    inputSchema: z.object({
      ...defineConnectionSchema(),
      outputPath: z.string().trim().min(1).optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: { ...IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS, destructiveHint: true },
  }, async (input) => {
    try {
      const captured = await withConnectedMiniProgram(options.runtimeHooks, workspaceRoot, input, async (miniProgram) => {
        const screenshot = await miniProgram.screenshot()
        if (screenshot == null) {
          throw new Error('DevTools screenshot returned no data.')
        }
        const normalizedBase64 = typeof screenshot === 'string'
          ? screenshot.replace(/^data:image\/[^;]+;base64,/i, '').trim()
          : Buffer.from(screenshot).toString('base64')
        const buffer = Buffer.from(normalizedBase64, 'base64')
        if (buffer.byteLength === 0) {
          throw new Error('DevTools screenshot returned empty data.')
        }
        const base64 = buffer.toString('base64')
        if (input.outputPath) {
          const resolvedOutputPath = createResolvedOutputPath(workspaceRoot, input.outputPath)
          await fs.mkdir(path.dirname(resolvedOutputPath), { recursive: true })
          await fs.writeFile(resolvedOutputPath, buffer)
          return {
            base64,
            result: {
              bytes: buffer.byteLength,
              mimeType: 'image/png' as const,
              path: resolvedOutputPath,
            },
            summary: {
              bytes: buffer.byteLength,
              mimeType: 'image/png' as const,
              path: resolvedOutputPath,
            },
          }
        }
        return {
          base64,
          result: {
            base64,
            bytes: buffer.byteLength,
            mimeType: 'image/png' as const,
          },
          summary: {
            bytes: buffer.byteLength,
            mimeType: 'image/png' as const,
          },
        }
      })
      return {
        content: [
          { type: 'text' as const, text: JSON.stringify(captured.summary, null, 2) },
          { type: 'image' as const, data: captured.base64, mimeType: 'image/png' },
        ],
        structuredContent: { result: captured.result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })

  server.registerTool('weapp_devtools_host_api', {
    title: 'Call wx Method',
    description: '调用小程序 wx API。',
    inputSchema: z.object({
      ...defineConnectionSchema(),
      method: z.string().trim().min(1),
      args: z.array(z.unknown()).optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: DESTRUCTIVE_OPEN_WORLD_TOOL_ANNOTATIONS,
  }, async (input) => {
    try {
      const result = await withConnectedMiniProgram(options.runtimeHooks, workspaceRoot, input, async (miniProgram) => {
        return {
          args: toSerializableValue(input.args ?? []),
          method: input.method,
          result: toSerializableValue(await miniProgram.callWxMethod(input.method, ...(input.args ?? []))),
        }
      })
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        structuredContent: { result },
      }
    }
    catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
      }
    }
  })
}

export async function createWeappIdeMcpServer(options: WeappIdeMcpServerOptions) {
  const { McpServer } = await import('@modelcontextprotocol/server')
  const server = new McpServer({
    name: 'weapp-ide-cli',
    version: '1.0.0',
  })

  registerWeappIdeMcpTools(server, options)
  return {
    close: async () => undefined,
    server,
  }
}
