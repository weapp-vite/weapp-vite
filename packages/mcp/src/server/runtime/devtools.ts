import type { McpServer } from '@modelcontextprotocol/server'
import type {
  RuntimeSessionManager,
} from './shared'
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import {
  DESTRUCTIVE_OPEN_WORLD_TOOL_ANNOTATIONS,
  formatJson,
  IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS,
  MUTATING_TOOL_ANNOTATIONS,
  READ_ONLY_TOOL_ANNOTATIONS,
  toolResultOutputSchema,
  toToolError,
  toToolResult,
} from '../../utils'
import {
  buildUrl,
  callRequiredMethod,
  captureMiniProgramScreenshot,
  compactObject,
  connectionInputSchema,
  connectionSchema,
  DEFAULT_SCREENSHOT_TIMEOUT,
  toSerializableValue,
} from './shared'

const navigateSchema = {
  ...connectionInputSchema,
  path: z.string().trim().min(1).optional(),
  query: z.record(z.string(), z.string()).optional(),
  transition: z.enum(['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack']).optional(),
  waitMs: z.number().int().nonnegative().optional(),
}

const screenshotSchema = {
  ...connectionInputSchema,
  outputPath: z.string().trim().min(1).optional(),
}

const hostApiSchema = {
  ...connectionInputSchema,
  method: z.string().trim().min(1),
  args: z.array(z.unknown()).optional(),
}

export function registerDevtoolsRuntimeTools(
  server: McpServer,
  manager: RuntimeSessionManager,
) {
  server.registerTool('weapp_devtools_connect', {
    title: 'Ensure Mini Program Connection',
    description: '确保微信开发者工具 automator 会话可用，并返回当前页面与系统信息。',
    inputSchema: z.object({
      ...connectionInputSchema,
      reconnect: z.boolean().optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS,
  }, async ({ reconnect, ...connection }) => {
    try {
      if (reconnect) {
        await manager.close(connection)
      }

      const result = await manager.withMiniProgram(connection, async (miniProgram) => {
        const page = await miniProgram.currentPage().catch(() => null)
        manager.rememberPage(connection, page)
        const systemInfo = await miniProgram.systemInfo().catch(() => null)
        return {
          connected: true,
          projectPath: connection.projectPath,
          resolvedProjectPath: manager.resolveProjectPath(connection.projectPath),
          currentPage: page ? { path: page.path, query: toSerializableValue(page.query) } : null,
          systemInfo: toSerializableValue(systemInfo),
        }
      })
      return toToolResult(result)
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_route', {
    title: 'Navigate Mini Program',
    description: '在小程序内执行 navigateTo、redirectTo、reLaunch、switchTab 或 navigateBack。',
    inputSchema: z.object(navigateSchema),
    outputSchema: toolResultOutputSchema,
    annotations: MUTATING_TOOL_ANNOTATIONS,
  }, async ({ path: pagePath, query, transition = 'navigateTo', waitMs, ...connection }) => {
    try {
      const result = await manager.withMiniProgram(connection, async (miniProgram) => {
        if (transition === 'navigateBack') {
          const page = await miniProgram.navigateBack()
          manager.rememberPage(connection, page)
          if (waitMs && page) {
            await page.waitFor(waitMs)
          }
          return {
            transition,
            activePage: page ? { path: page.path, query: toSerializableValue(page.query) } : null,
          }
        }

        if (!pagePath) {
          throw new Error('transition 不是 navigateBack 时必须提供 path。')
        }

        const url = buildUrl(pagePath, query)
        const page = await callRequiredMethod<Awaited<ReturnType<typeof miniProgram.currentPage>>>(
          miniProgram,
          transition,
          url,
        )
        manager.rememberPage(connection, page)
        if (waitMs && page) {
          await page.waitFor(waitMs)
        }

        return {
          transition,
          url,
          activePage: page ? { path: page.path, query: toSerializableValue(page.query) } : null,
        }
      })
      return toToolResult(result)
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_active_page', {
    title: 'Current Mini Program Page',
    description: '获取当前页面路径、查询参数、尺寸、滚动位置；可选返回页面 data。',
    inputSchema: z.object({
      ...connectionInputSchema,
      withData: z.boolean().optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async ({ withData, ...connection }) => {
    try {
      const result = await manager.withPage(connection, async (page) => {
        const [size, scrollTop, data] = await Promise.all([
          page.size().catch(() => null),
          page.scrollTop().catch(() => null),
          withData ? page.data().catch(() => null) : Promise.resolve(undefined),
        ])

        return compactObject({
          path: page.path,
          query: toSerializableValue(page.query),
          size: toSerializableValue(size),
          scrollTop: toSerializableValue(scrollTop),
          data: toSerializableValue(data),
        })
      })
      return toToolResult(result)
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_page_stack', {
    title: 'Mini Program Page Stack',
    description: '获取当前小程序页面栈。',
    inputSchema: connectionSchema,
    outputSchema: toolResultOutputSchema,
    annotations: READ_ONLY_TOOL_ANNOTATIONS,
  }, async (connection) => {
    try {
      const result = await manager.withMiniProgram(connection, async (miniProgram) => {
        const stack = await miniProgram.pageStack()
        return stack.map(page => ({
          path: page.path,
          query: toSerializableValue(page.query),
        }))
      })
      return toToolResult(result)
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_capture', {
    title: 'Mini Program Screenshot',
    description: '截取当前小程序视口，返回标准 image 内容块与 base64，或保存到 workspaceRoot 相对 outputPath。',
    inputSchema: z.object(screenshotSchema),
    outputSchema: toolResultOutputSchema,
    annotations: { ...IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS, destructiveHint: true },
  }, async ({ outputPath, ...connection }) => {
    try {
      const captured = await manager.withMiniProgram(connection, async (miniProgram) => {
        const buffer = await captureMiniProgramScreenshot(
          miniProgram,
          connection.timeout ?? DEFAULT_SCREENSHOT_TIMEOUT,
        )
        const base64 = buffer.toString('base64')

        if (outputPath) {
          const resolvedOutputPath = manager.resolveWorkspacePath(outputPath)
          await fs.mkdir(path.dirname(resolvedOutputPath), { recursive: true })
          await fs.writeFile(resolvedOutputPath, buffer)
          return {
            base64,
            result: {
              path: resolvedOutputPath,
              bytes: buffer.length,
              mimeType: 'image/png' as const,
            },
            summary: {
              path: resolvedOutputPath,
              bytes: buffer.length,
              mimeType: 'image/png' as const,
            },
          }
        }

        return {
          base64,
          result: {
            base64,
            bytes: buffer.length,
            mimeType: 'image/png' as const,
          },
          summary: {
            bytes: buffer.length,
            mimeType: 'image/png' as const,
          },
        }
      })
      return {
        content: [
          {
            type: 'text' as const,
            text: formatJson(captured.summary),
          },
          {
            type: 'image' as const,
            data: captured.base64,
            mimeType: 'image/png',
          },
        ],
        structuredContent: {
          result: captured.result,
        },
      }
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_host_api', {
    title: 'Call wx Method',
    description: '调用微信小程序 wx API，例如 wx.pageScrollTo。',
    inputSchema: z.object(hostApiSchema),
    outputSchema: toolResultOutputSchema,
    annotations: DESTRUCTIVE_OPEN_WORLD_TOOL_ANNOTATIONS,
  }, async ({ method, args, ...connection }) => {
    try {
      const result = await manager.withMiniProgram(connection, async (miniProgram) => {
        const callArgs = args ?? []
        const callResult = await miniProgram.callWxMethod(method, ...callArgs)
        return {
          method,
          args: toSerializableValue(callArgs),
          result: toSerializableValue(callResult),
        }
      })
      return toToolResult(result)
    }
    catch (error) {
      return toToolError(error)
    }
  })

  server.registerTool('weapp_devtools_console', {
    title: 'Get Mini Program Logs',
    description: '读取 MCP 会话捕获到的小程序 console/exception 日志；可选读取后清空。',
    inputSchema: z.object({
      clear: z.boolean().optional(),
    }),
    outputSchema: toolResultOutputSchema,
    annotations: MUTATING_TOOL_ANNOTATIONS,
  }, async ({ clear }) => {
    try {
      const logs = manager.getLogs()
      if (clear) {
        manager.clearLogs()
      }
      return toToolResult({
        count: logs.length,
        logs,
      })
    }
    catch (error) {
      return toToolError(error)
    }
  })
}
