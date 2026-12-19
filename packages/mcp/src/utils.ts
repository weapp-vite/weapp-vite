import { z } from 'zod'

/** 通用 MCP 工具结构化返回 schema，保留 result 字段以兼容动态负载。 */
export const toolResultOutputSchema = z.object({
  result: z.unknown(),
})

/** 纯只读、幂等且仅作用于本地工作区或运行时的工具注解。 */
export const READ_ONLY_TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** 非破坏性、幂等且作用于本地工作区或运行时的工具注解。 */
export const IDEMPOTENT_MUTATING_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** 非破坏性、非幂等且作用于本地工作区或运行时的工具注解。 */
export const MUTATING_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

/** 可能修改状态或产生副作用的本地工具注解。 */
export const DESTRUCTIVE_LOCAL_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const

/** 可执行任意命令或访问外部环境的工具注解。 */
export const DESTRUCTIVE_OPEN_WORLD_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const

export function formatJson(value: unknown) {
  return JSON.stringify(value, null, 2)
}

export function normalizeErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

export function toToolResult(data: unknown, text?: string) {
  return {
    content: [{
      type: 'text' as const,
      text: text ?? formatJson(data),
    }],
    structuredContent: {
      result: data,
    },
  }
}

export function toToolError(error: unknown) {
  const message = normalizeErrorMessage(error)
  return {
    isError: true,
    content: [{
      type: 'text' as const,
      text: message,
    }],
  }
}
