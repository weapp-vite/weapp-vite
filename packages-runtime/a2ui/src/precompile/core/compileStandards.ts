/* eslint-disable style/max-statements-per-line -- 标准 schema 遍历按 Zod 节点类型直接编码。 */
import type { SerializedSchemaDefinition } from './schemaTypes.ts'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

interface ZodDefinition {
  typeName: string
  description?: string
  a2uiChildRef?: unknown
  checks?: unknown[]
  coerce?: boolean
  minLength?: unknown
  maxLength?: unknown
  exactLength?: unknown
  value?: unknown
  values?: unknown[]
  defaultValue?: () => unknown
  innerType?: ZodSchema
  getter?: () => ZodSchema
  options?: ZodSchema[]
  left?: ZodSchema
  right?: ZodSchema
  type?: ZodSchema
  keyType?: ZodSchema
  valueType?: ZodSchema
  shape?: () => Record<string, ZodSchema>
  unknownKeys?: string
  catchall?: ZodSchema
  effect?: { type: string }
  schema?: ZodSchema
}

interface ZodSchema {
  _def: ZodDefinition
}

interface CommonSchemaModule {
  AccessibilityAttributesSchema: ZodSchema
  ComponentCommonSchema: ZodSchema
  CheckableSchema: ZodSchema
  CheckRuleSchema: ZodSchema
  CommonSchemas: Record<string, ZodSchema>
}

interface SystemFunctionModule {
  IndexApi: { schema: ZodSchema }
}

export async function compileStandardSchemas(coreRoot: string, commonNames: ReadonlySet<string> = new Set()): Promise<string> {
  const load = (path: string): Promise<unknown> => import(/* @vite-ignore */ pathToFileURL(resolve(coreRoot, 'src', path)).href)
  const [common, v1, system] = await Promise.all([
    load('types/common-types.js'),
    load('v1_0/schema/common-types.js'),
    load('v1_0/functions/system_functions.js'),
  ]) as [CommonSchemaModule, CommonSchemaModule, SystemFunctionModule]
  const definitions: SerializedSchemaDefinition[] = []
  const ids = new Map<ZodSchema, number>()

  function classifyRefinement(schema: ZodSchema, description: string | undefined): string {
    const reference = description?.split('|')[0].split('/').at(-1)
    if (reference === 'DataBinding') { return 'binding' }
    if (reference === 'FunctionCall' || reference === 'FunctionCommon') { return 'call' }
    if (reference === 'IndexSystemFunction') { return 'index' }
    if (reference === 'Extensions') { return 'extensions' }
    if (schema._def.schema?._def.typeName === 'ZodRecord' && !description) { return 'literalRecord' }
    throw new Error(`Unsupported standard refinement ${description}`)
  }

  function visit(schema: ZodSchema): number {
    const existing = ids.get(schema)
    if (existing !== undefined) { return existing }
    const id = definitions.length
    ids.set(schema, id)
    const source = schema._def
    const { typeName, description, a2uiChildRef } = source
    const def: SerializedSchemaDefinition = { typeName, description, a2uiChildRef }
    definitions.push(def)
    switch (typeName) {
      case 'ZodAny':
      case 'ZodUnknown':
      case 'ZodNever':
      case 'ZodBoolean':
        break
      case 'ZodString':
      case 'ZodNumber':
        assert.equal(source.checks?.length ?? 0, 0, 'Unexpected standard scalar check')
        if (source.coerce) { def.coerce = true }
        break
      case 'ZodLiteral': def.value = source.value; break
      case 'ZodEnum': def.values = source.values; break
      case 'ZodDefault':
        assert(source.defaultValue, 'Missing standard default function')
        def.default = source.defaultValue()
      // fall through
      case 'ZodOptional':
      case 'ZodNullable': assert(source.innerType); def.innerType = visit(source.innerType); break
      case 'ZodLazy': assert(source.getter); def.target = visit(source.getter()); break
      case 'ZodUnion': assert(source.options); def.options = source.options.map(visit); break
      case 'ZodIntersection':
        assert(source.left && source.right)
        def.left = visit(source.left)
        def.right = visit(source.right)
        break
      case 'ZodArray':
        assert(source.type)
        assert(!source.minLength && !source.maxLength && !source.exactLength, 'Unexpected standard array constraint')
        def.type = visit(source.type)
        break
      case 'ZodRecord':
        assert(source.keyType && source.valueType)
        def.keyType = visit(source.keyType)
        def.valueType = visit(source.valueType)
        break
      case 'ZodObject':
        assert(source.shape && source.catchall)
        def.shape = Object.fromEntries(Object.entries(source.shape()).map(([key, value]) => [key, visit(value)]))
        def.unknownKeys = source.unknownKeys
        def.catchall = visit(source.catchall)
        break
      case 'ZodEffects':
        assert(source.effect && source.schema)
        assert.equal(source.effect.type, 'refinement')
        def.schema = visit(source.schema)
        def.refinement = classifyRefinement(schema, description)
        break
      default: throw new Error(`Unsupported standard schema type ${typeName}`)
    }
    return id
  }

  const table: Record<string, number> = {
    ...Object.fromEntries((['AccessibilityAttributesSchema', 'ComponentCommonSchema', 'CheckableSchema', 'CheckRuleSchema'] as const).map(name => [name, visit(common[name])])),
    ...Object.fromEntries((['ComponentCommonSchema', 'CheckableSchema', 'CheckRuleSchema', 'AccessibilityAttributesSchema'] as const).map(name => [`v1${name}`, visit(v1[name])])),
    IndexArgsSchema: visit(system.IndexApi.schema),
  }
  const commonTable: Record<string, number> = Object.fromEntries([...commonNames].sort().map((name) => {
    assert(Object.hasOwn(common.CommonSchemas, name), `Unknown standard schema ${name}`)
    return [name, visit(common.CommonSchemas[name])]
  }))
  return `import { prepareStandardSchemas } from '@wevu/a2ui-precompiled/schema-runtime'
import { isValidUax31Identifier } from '@wevu/a2ui-precompiled/uax31'
const refinement = {
  binding(value, add) {
    if (value['@path'] === undefined && value.path === undefined) add({ message: "Either '@path' or 'path' must be provided." })
  },
  call(value, add) {
    if (value['@call'] === undefined && value.call === undefined) add({ message: "Either '@call' or 'call' must be provided." })
  },
  index(value, add) {
    if (value['@call'] === undefined && value.call === undefined) add({ message: "Either '@call' or 'call' must be '@index'." })
  },
  extensions(value, add) {
    for (const key in value) {
      if (!isValidUax31Identifier(key)) add({ path: [key], message: 'Invalid extension key "' + key + '": Keys MUST be Unicode identifiers (UAX #31).' })
    }
  },
  literalRecord(value, add) {
    if (['@path', 'path', '@call', 'call'].some(key => key in value)) add({})
  },
}
const schemas = prepareStandardSchemas(${JSON.stringify(definitions)}, refinement)
${Object.entries(table).map(([name, id]) => `export const ${name} = schemas[${id}]`).join('\n')}
export const catalogStandards = { ${Object.entries(commonTable).map(([name, id]) => `${JSON.stringify(name)}: schemas[${id}]`).join(', ')} }
`
}
