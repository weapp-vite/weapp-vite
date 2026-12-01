export type SchemaPath = Array<string | number>

export interface SchemaIssue {
  code: string
  path: SchemaPath
  message: string
  dirty?: boolean
  expected?: unknown
  received?: unknown
  options?: unknown[]
  keys?: string[]
  unionErrors?: SchemaErrorLike[]
}

export interface SchemaErrorLike extends Error {
  issues: SchemaIssue[]
  errors: SchemaIssue[]
}

export type SafeParseResult<T = unknown>
  = | { success: true, data: T }
    | { success: false, error: SchemaErrorLike }

export interface SchemaParser<T = unknown> {
  safeParse: (value: unknown) => SafeParseResult<T>
  parse?: (value: unknown) => T
}

export interface RuntimeSchemaDefinition {
  typeName?: string
  description?: string
  a2uiChildRef?: unknown
  coerce?: boolean
  value?: unknown
  values?: unknown[]
  defaultValue?: () => unknown
  innerType?: RuntimeSchema
  getter?: () => RuntimeSchema
  options?: RuntimeSchema[]
  left?: RuntimeSchema
  right?: RuntimeSchema
  type?: RuntimeSchema
  keyType?: RuntimeSchema
  valueType?: RuntimeSchema
  shape?: () => Record<string, RuntimeSchema>
  unknownKeys?: string
  catchall?: RuntimeSchema
  schema?: RuntimeSchema
  effect?: { type: string }
  [key: string]: unknown
}

export interface RuntimeSchema extends SchemaParser {
  _def: RuntimeSchemaDefinition
  readonly description?: string
  readonly shape?: Record<string, RuntimeSchema>
  readonly element?: RuntimeSchema
  readonly options?: RuntimeSchema[]
  readonly valueSchema?: RuntimeSchema
  unwrap: () => RuntimeSchema | undefined
  parse: (value: unknown) => unknown
  optional: () => RuntimeSchema
}

export interface SerializedSchemaDefinition {
  typeName: string
  description?: string
  a2uiChildRef?: unknown
  coerce?: boolean
  value?: unknown
  values?: unknown[]
  default?: unknown
  innerType?: number
  target?: number
  options?: number[]
  left?: number
  right?: number
  type?: number
  keyType?: number
  valueType?: number
  shape?: Record<string, number>
  unknownKeys?: string
  catchall?: number
  schema?: number
  refinement?: string
  [key: string]: unknown
}

export type ValidationFunction = (value: unknown, path: SchemaPath, issues: SchemaIssue[]) => unknown

export type RefinementFunction = (
  value: unknown,
  addIssue: (issue: Partial<SchemaIssue> & { path?: SchemaPath }) => void,
) => void
