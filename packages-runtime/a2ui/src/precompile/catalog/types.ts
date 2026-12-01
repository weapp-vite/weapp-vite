export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = Record<string, unknown>

export interface SchemaIssue {
  code: string
  path: Array<string | number>
  message: string
  dirty?: boolean
  expected?: unknown
  received?: unknown
  options?: unknown[]
  keys?: string[]
  unionErrors?: SchemaError[]
}

export interface SchemaError extends Error {
  name: 'ZodError'
  issues: SchemaIssue[]
  errors: SchemaIssue[]
}

export type SafeParseResult
  = | { success: true, data: unknown }
    | { success: false, error: SchemaError }

export interface SchemaParser {
  safeParse: (value: unknown) => SafeParseResult
  parse: (value: unknown) => unknown
}

export type SchemaType
  = | 'null'
    | 'array'
    | 'object'
    | 'integer'
    | 'number'
    | 'string'
    | 'boolean'

export interface PatternProperty {
  pattern: string
  schema: CompiledValidatorNode
}

export interface CompiledValidatorNode {
  kind: 'schema' | 'ref' | 'any' | 'never' | 'standard'
  target?: string
  name?: string
  schema?: SchemaFacade
  type?: SchemaType | SchemaType[]
  const?: unknown
  enum?: unknown[]
  defaultValue?: unknown
  description?: string
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  pattern?: string
  format?: string
  minItems?: number
  maxItems?: number
  properties?: Record<string, CompiledValidatorNode>
  patternProperties?: PatternProperty[]
  required?: string[]
  requiredAny?: string[][]
  additional?: boolean | CompiledValidatorNode
  unevaluated?: boolean | CompiledValidatorNode
  items?: CompiledValidatorNode
  propertyNames?: CompiledValidatorNode
  oneOf?: CompiledValidatorNode[]
  anyOf?: CompiledValidatorNode[]
  allOf?: CompiledValidatorNode[]
  not?: CompiledValidatorNode
}

export interface ExpandedSchemaMetadata {
  typeName: string
  description?: string
  a2uiChildRef?: string
  shape?: Record<string, ExpandedSchemaMetadata>
  innerType?: ExpandedSchemaMetadata
  schema?: ExpandedSchemaMetadata
  type?: ExpandedSchemaMetadata
  valueType?: ExpandedSchemaMetadata
  keyType?: ExpandedSchemaMetadata
  left?: ExpandedSchemaMetadata
  right?: ExpandedSchemaMetadata
  in?: ExpandedSchemaMetadata
  out?: ExpandedSchemaMetadata
  catchall?: ExpandedSchemaMetadata
  options?: ExpandedSchemaMetadata[]
  value?: unknown
  values?: unknown[]
  defaultValue?: unknown
  effectType?: string
  unknownKeys?: string
  checks?: unknown[]
}

export interface SerializedSchemaMetadata {
  typeName: string
  description?: string
  a2uiChildRef?: string
  shape?: Record<string, number>
  innerType?: number
  schema?: number
  type?: number
  valueType?: number
  keyType?: number
  left?: number
  right?: number
  in?: number
  out?: number
  catchall?: number
  options?: number[]
  value?: unknown
  values?: unknown[]
  defaultValue?: unknown
  effectType?: string
  unknownKeys?: string
  checks?: unknown[]
}

export interface SchemaDefinition {
  typeName?: string
  description?: string
  a2uiChildRef?: string
  shape?: () => Record<string, SchemaFacade>
  innerType?: SchemaFacade
  schema?: SchemaFacade
  type?: SchemaFacade
  valueType?: SchemaFacade
  keyType?: SchemaFacade
  left?: SchemaFacade
  right?: SchemaFacade
  in?: SchemaFacade
  out?: SchemaFacade
  catchall?: SchemaFacade
  options?: SchemaFacade[]
  value?: unknown
  values?: unknown[]
  defaultValue?: () => unknown
  effect?: { type: string }
  unknownKeys?: string
  checks?: unknown[]
}

export interface SchemaFacade extends SchemaParser {
  _def: SchemaDefinition
  description?: string
  shape?: Record<string, SchemaFacade>
  element?: SchemaFacade
  valueSchema?: SchemaFacade
  options?: SchemaFacade[]
  unwrap: () => SchemaFacade
}

export interface CompiledMixinLayoutData {
  customKeys: string[]
  schemaKeys: Array<[string, string]>
}

export interface CompiledComponentData {
  name: string
  validator: CompiledValidatorNode
  metadata: number
  compiledMixinLayout: CompiledMixinLayoutData
  allowedParents?: string[]
  allowedChildren?: string[]
  entryMetadata?: unknown
}

export interface CompiledFunctionData {
  name: string
  validator: CompiledValidatorNode
  metadata: number
  returnType?: string
  description?: string
  allowedCallers?: unknown
  requiresUserActivation?: boolean
}

export interface CompiledCatalogFields {
  id: string
  protocolVersion: '1.0'
}

export interface CompiledCatalogData {
  catalog: CompiledCatalogFields
  definitions: Record<string, CompiledValidatorNode>
  metadataDefinitions: SerializedSchemaMetadata[]
  components: CompiledComponentData[]
  functions: CompiledFunctionData[]
}

export interface CompiledComponentApi {
  name: string
  schema: SchemaFacade
  allowedParents?: string[]
  allowedChildren?: string[]
  metadata?: unknown
  compiledMixinLayout: {
    customKeys: Set<string>
    schemaKeys: Map<string, string>
  }
}

export interface CompiledFunctionApi {
  name: string
  schema: SchemaFacade
  returnType?: string
  description?: string
  allowedCallers?: unknown
  requiresUserActivation?: boolean
}

export interface CompiledCatalog extends CompiledCatalogFields {
  components: Map<string, CompiledComponentApi>
  functions: Map<string, CompiledFunctionApi>
}

export type CompiledStandards = Record<string, SchemaFacade>

export interface CompileCatalogOptions {
  coreRoot: string
}
