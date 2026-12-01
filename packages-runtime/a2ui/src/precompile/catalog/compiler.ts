/* eslint-disable style/max-statements-per-line -- 预编译器按 JSON Schema 分支逐项构造紧凑的中间表示。 */
import type {
  CompileCatalogOptions,
  CompiledCatalogData,
  CompiledValidatorNode,
  ExpandedSchemaMetadata,
  JsonObject,
  SerializedSchemaMetadata,
} from './types.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

interface BuildSchemaDefinition {
  typeName: string
  description?: string
  a2uiChildRef?: string
  shape?: () => Record<string, BuildSchema>
  innerType?: BuildSchema
  schema?: BuildSchema
  type?: BuildSchema
  valueType?: BuildSchema
  keyType?: BuildSchema
  left?: BuildSchema
  right?: BuildSchema
  in?: BuildSchema
  out?: BuildSchema
  catchall?: BuildSchema
  options?: BuildSchema[] | Map<unknown, BuildSchema>
  value?: unknown
  values?: unknown[]
  defaultValue?: () => unknown
  effect?: { type: string }
  checks?: Array<Record<string, unknown> & { regex?: RegExp }>
  unknownKeys?: string
}

interface BuildSchema {
  _def: BuildSchemaDefinition
  shape?: Record<string, BuildSchema>
}

interface CoreComponentApi {
  schema: BuildSchema
  allowedParents?: string[]
  allowedChildren?: string[]
  metadata?: unknown
}

interface CoreFunctionApi {
  schema: BuildSchema
  returnType?: string
  description?: string
  allowedCallers?: unknown
  requiresUserActivation?: boolean
}

interface CoreCatalog {
  id: string
  protocolVersion: string
  components: Map<string, CoreComponentApi>
  functions: Map<string, CoreFunctionApi>
}

interface CoreCatalogConstructor {
  fromJson: (catalog: JsonObject) => CoreCatalog
}

interface CompiledMixinLayout {
  customKeys: Set<string>
  schemaKeys: Map<string, string>
}

interface Tooling {
  Catalog: CoreCatalogConstructor
  componentMixinLayout: (schema: BuildSchema) => CompiledMixinLayout
  common: JsonObject
}

interface CompileContext {
  catalog: JsonObject
  common: JsonObject
  document: JsonObject
  documentKind: 'catalog' | 'common'
  referenced?: Set<string>
}

const toolingCache = new Map<string, Promise<Tooling>>()

async function loadTooling(coreRoot: string): Promise<Tooling> {
  const absolute = resolve(coreRoot)
  if (!toolingCache.has(absolute)) {
    const loading = Promise.all([
      import(/* @vite-ignore */ pathToFileURL(resolve(absolute, 'src/catalog/index.js')).href),
      import(/* @vite-ignore */ pathToFileURL(resolve(absolute, 'src/catalog/component_envelope.js')).href),
      readFile(resolve(absolute, 'src/v1_0/schemas/common_types.json'), 'utf8').then(text => JSON.parse(text) as JsonObject),
    ]).then(([catalog, envelope, common]) => ({
      Catalog: catalog.Catalog as CoreCatalogConstructor,
      componentMixinLayout: envelope.componentMixinLayout as (schema: BuildSchema) => CompiledMixinLayout,
      common,
    }))
    toolingCache.set(absolute, loading)
    loading.catch(() => toolingCache.delete(absolute))
  }
  return toolingCache.get(absolute)!
}

const schemaKeys = new Set([
  '$ref',
  'type',
  'const',
  'enum',
  'default',
  'description',
  'title',
  'properties',
  'required',
  'additionalProperties',
  'unevaluatedProperties',
  'items',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'propertyNames',
  'minItems',
  'maxItems',
  'patternProperties',
  'allowedParents',
  'allowedChildren',
  'returnType',
  'allowedCallers',
  'requiresUserActivation',
  'metadata',
  'discriminator',
  'if',
  'then',
  'else',
  'format',
])

function resolvePointer(root: JsonObject, fragment: string): unknown {
  if (!fragment.startsWith('#/')) { throw new Error(`Unsupported reference fragment '${fragment}'`) }
  let value: unknown = root
  for (const token of fragment.slice(2).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~')
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) { throw new Error(`Unresolved reference '${fragment}'`) }
    value = (value as JsonObject)[key]
  }
  return value
}

function compileReference(ref: string, context: CompileContext): string {
  const [file, fragment = ''] = ref.split('#')
  const pointer = fragment.startsWith('/') ? fragment.slice(1) : fragment
  if (file.split('/').at(-1) === 'common_types.json') {
    resolvePointer(context.common, `#${fragment}`)
    const target = `common:${pointer}`
    context.referenced?.add(target)
    return target
  }
  if (file === '' || file === 'catalog.json') {
    const name = fragment.split('/').at(-1)
    if (name === 'anyFunction') {
      context.referenced?.add('catalog:anyFunction')
      return 'catalog:anyFunction'
    }
    const source = file === '' ? context.document : context.catalog
    resolvePointer(source, `#${fragment}`)
    const target = `${file === '' ? context.documentKind : 'catalog'}:${pointer}`
    context.referenced?.add(target)
    return target
  }
  throw new Error(`Unsupported reference document '${file}'`)
}

function compileValidatorSchema(
  schema: unknown,
  context: CompileContext,
  path = '#',
): CompiledValidatorNode {
  if (schema === true) { return { kind: 'any' } }
  if (schema === false) { return { kind: 'never' } }
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) { throw new Error(`Expected schema object at ${path}`) }
  const object = schema as JsonObject
  for (const key of Object.keys(object)) {
    if (!schemaKeys.has(key)) { throw new Error(`Unsupported JSON Schema keyword '${key}' at ${path}`) }
  }
  if (typeof object.$ref === 'string') {
    return {
      kind: 'ref',
      target: compileReference(object.$ref, context),
      description: typeof object.description === 'string' ? object.description : undefined,
    }
  }
  const node: CompiledValidatorNode = { kind: 'schema' }
  const directKeys = ['type', 'const', 'enum', 'description', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'format'] as const
  for (const key of directKeys) {
    if (object[key] !== undefined) { Object.assign(node, { [key]: object[key] }) }
  }
  if (object.default !== undefined) { node.defaultValue = object.default }
  if (object.properties && typeof object.properties === 'object' && !Array.isArray(object.properties)) {
    node.properties = Object.fromEntries(Object.entries(object.properties).map(([key, child]) => [key, compileValidatorSchema(child, context, `${path}/properties/${key}`)]))
  }
  if (object.patternProperties && typeof object.patternProperties === 'object' && !Array.isArray(object.patternProperties)) {
    node.patternProperties = Object.entries(object.patternProperties).map(([pattern, child]) => ({
      pattern,
      schema: compileValidatorSchema(child, context, `${path}/patternProperties/${pattern}`),
    }))
  }
  if (Array.isArray(object.required) && object.required.every(item => typeof item === 'string')) {
    node.required = object.required
  }
  if (object.additionalProperties !== undefined) {
    node.additional = typeof object.additionalProperties === 'object'
      ? compileValidatorSchema(object.additionalProperties, context, `${path}/additionalProperties`)
      : Boolean(object.additionalProperties)
  }
  if (object.unevaluatedProperties !== undefined) {
    node.unevaluated = typeof object.unevaluatedProperties === 'object'
      ? compileValidatorSchema(object.unevaluatedProperties, context, `${path}/unevaluatedProperties`)
      : Boolean(object.unevaluatedProperties)
  }
  if (object.items !== undefined) { node.items = compileValidatorSchema(object.items, context, `${path}/items`) }
  if (object.propertyNames !== undefined) { node.propertyNames = compileValidatorSchema(object.propertyNames, context, `${path}/propertyNames`) }
  for (const key of ['oneOf', 'anyOf', 'allOf']) {
    const branches = object[key]
    if (!Array.isArray(branches)) { continue }
    const requiredGroups = key === 'anyOf' && branches.every(branch =>
      branch && typeof branch === 'object' && !Array.isArray(branch)
      && Object.keys(branch).every(name => name === 'required')
      && Array.isArray((branch as JsonObject).required) && ((branch as JsonObject).required as unknown[]).length > 0)
    if (requiredGroups) {
      node.requiredAny = branches.map(branch => [...((branch as JsonObject).required as string[])])
    }
    else {
      const compiled = branches.map((branch, index) => compileValidatorSchema(branch, context, `${path}/${key}/${index}`))
      if (key === 'oneOf') { node.oneOf = compiled }
      else if (key === 'anyOf') { node.anyOf = compiled }
      else { node.allOf = compiled }
    }
  }
  if (object.not !== undefined) { node.not = compileValidatorSchema(object.not, context, `${path}/not`) }
  return node
}

function compileSchemaMetadata(
  schema: BuildSchema,
  seen = new Map<BuildSchema, true>(),
): ExpandedSchemaMetadata {
  if (!schema || typeof schema !== 'object' || !schema._def) { throw new Error('Expected a build-time Zod schema') }
  if (seen.has(schema)) { throw new Error(`Cyclic Zod metadata graph is unsupported at ${schema._def.typeName}`) }
  const nextSeen = new Map(seen).set(schema, true)
  const def = schema._def
  const node: ExpandedSchemaMetadata = {
    typeName: def.typeName,
    description: def.description,
    a2uiChildRef: def.a2uiChildRef,
  }
  if (def.typeName === 'ZodObject') {
    const shape = (typeof def.shape === 'function' ? def.shape() : schema.shape) ?? {}
    node.shape = Object.fromEntries(Object.entries(shape).map(([key, child]) => [key, compileSchemaMetadata(child, nextSeen)]))
    node.unknownKeys = def.unknownKeys
  }
  const childKeys = ['innerType', 'schema', 'type', 'valueType', 'keyType', 'left', 'right', 'in', 'out', 'catchall'] as const
  for (const key of childKeys) {
    const child = def[key]
    if (child?._def) { node[key] = compileSchemaMetadata(child, nextSeen) }
  }
  if (def.options) {
    const options = def.options instanceof Map ? [...def.options.values()] : [...def.options]
    node.options = options.map(option => compileSchemaMetadata(option, nextSeen))
  }
  if (def.value !== undefined) { node.value = def.value }
  if (def.values !== undefined) { node.values = def.values }
  if (def.defaultValue) { node.defaultValue = def.defaultValue() }
  if (def.effect) { node.effectType = def.effect.type }
  if (def.checks) { node.checks = def.checks.map(check => ({ ...check, regex: check.regex?.source })) }
  const supported = new Set([
    'ZodObject',
    'ZodUnion',
    'ZodArray',
    'ZodString',
    'ZodDefault',
    'ZodOptional',
    'ZodNumber',
    'ZodEffects',
    'ZodRecord',
    'ZodUnknown',
    'ZodLiteral',
    'ZodEnum',
    'ZodBoolean',
    'ZodAny',
    'ZodIntersection',
    'ZodPipeline',
    'ZodLazy',
    'ZodNullable',
    'ZodNever',
  ])
  if (!supported.has(def.typeName)) { throw new Error(`Unsupported Zod metadata node '${def.typeName}'`) }
  return node
}

function compactMetadata(roots: ExpandedSchemaMetadata[]): {
  definitions: SerializedSchemaMetadata[]
  roots: number[]
} {
  const definitions: SerializedSchemaMetadata[] = []
  const keys = new Map<string, number>()
  const childKeys = new Set([
    'innerType',
    'schema',
    'type',
    'valueType',
    'keyType',
    'left',
    'right',
    'in',
    'out',
    'catchall',
  ])
  function intern(node: ExpandedSchemaMetadata): number {
    const compact: SerializedSchemaMetadata = { typeName: node.typeName }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'shape') {
        compact.shape = Object.fromEntries(Object.entries(value as Record<string, ExpandedSchemaMetadata>).map(([name, child]) => [name, intern(child)]))
      }
      else if (key === 'options') {
        compact.options = (value as ExpandedSchemaMetadata[]).map(intern)
      }
      else if (childKeys.has(key)) {
        Object.assign(compact, { [key]: intern(value as ExpandedSchemaMetadata) })
      }
      else {
        Object.assign(compact, { [key]: value })
      }
    }
    const signature = JSON.stringify(compact)
    const existing = keys.get(signature)
    if (existing !== undefined) { return existing }
    const id = definitions.length
    keys.set(signature, id)
    definitions.push(compact)
    return id
  }
  return { definitions, roots: roots.map(intern) }
}

function componentValidatorSchema(authored: JsonObject): JsonObject {
  function strip(schema: unknown): unknown {
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) { return schema }
    const result = structuredClone(schema) as JsonObject
    if (result.properties && typeof result.properties === 'object' && !Array.isArray(result.properties)) {
      const properties = result.properties as JsonObject
      delete properties.id
      delete properties.component
      delete properties['@catalogId']
    }
    if (Array.isArray(result.required)) {
      result.required = result.required.filter((key): key is string =>
        typeof key === 'string' && !['id', 'component', '@catalogId'].includes(key))
    }
    for (const key of ['allOf', 'anyOf', 'oneOf']) {
      if (Array.isArray(result[key])) { result[key] = result[key].map(strip) }
    }
    if (result.not !== undefined) { result.not = strip(result.not) }
    return result
  }
  const schema = strip(authored) as JsonObject
  if (schema.allOf && schema.type === undefined) { schema.type = 'object' }
  if (schema.additionalProperties === undefined && schema.unevaluatedProperties === undefined) {
    if (schema.allOf) {
      schema.unevaluatedProperties = false
    }
    else { schema.additionalProperties = false }
  }
  return schema
}

function functionArgumentsSchema(authored: JsonObject): unknown {
  const properties = authored.properties
  if (properties && typeof properties === 'object' && !Array.isArray(properties) && (properties as JsonObject).args) {
    return (properties as JsonObject).args
  }
  if (authored.parameters) { return authored.parameters }
  throw new Error('Catalog function must declare properties.args or parameters')
}

function compileDefinitions(
  catalog: JsonObject,
  common: JsonObject,
  referenced: Set<string>,
): Record<string, CompiledValidatorNode> {
  const definitions: Record<string, CompiledValidatorNode> = Object.create(null) as Record<string, CompiledValidatorNode>
  const pending = [...referenced]
  for (let index = 0; index < pending.length; index++) {
    const target = pending[index]
    if (Object.hasOwn(definitions, target)) { continue }
    const nextReferences = new Set<string>()
    const contextBase = { catalog, common, referenced: nextReferences }
    if (target === 'catalog:anyFunction') {
      const catalogFunctions = catalog.functions && typeof catalog.functions === 'object' && !Array.isArray(catalog.functions)
        ? catalog.functions as JsonObject
        : {}
      const refs: CompiledValidatorNode[] = Object.keys(catalogFunctions).map((name) => {
        const functionTarget = `catalogFunction:${name}`
        nextReferences.add(functionTarget)
        return { kind: 'ref', target: functionTarget }
      })
      definitions[target] = refs.length === 0 ? { kind: 'never' } : { kind: 'schema', oneOf: refs }
    }
    else {
      const separator = target.indexOf(':')
      const kind = target.slice(0, separator)
      const pointer = target.slice(separator + 1)
      if (kind === 'common') {
        const schema = resolvePointer(common, `#/${pointer}`)
        definitions[target] = compileValidatorSchema(schema, { ...contextBase, document: common, documentKind: 'common' }, `common#/${pointer}`)
      }
      else if (kind === 'catalog') {
        const schema = resolvePointer(catalog, `#/${pointer}`)
        definitions[target] = compileValidatorSchema(schema, { ...contextBase, document: catalog, documentKind: 'catalog' }, `catalog#/${pointer}`)
      }
      else if (kind === 'catalogFunction') {
        const functions = catalog.functions && typeof catalog.functions === 'object' && !Array.isArray(catalog.functions)
          ? catalog.functions as JsonObject
          : {}
        const schema = functions[pointer]
        if (!schema) { throw new Error(`Missing catalog function '${pointer}'`) }
        definitions[target] = compileValidatorSchema(schema, { ...contextBase, document: catalog, documentKind: 'catalog' }, `catalog#/functions/${pointer}`)
      }
      else {
        throw new Error(`Unknown compiled definition target '${target}'`)
      }
    }
    for (const next of nextReferences) {
      if (!referenced.has(next)) {
        referenced.add(next)
        pending.push(next)
      }
    }
  }
  return definitions
}

export async function compileCatalog(
  catalog: JsonObject,
  { coreRoot }: CompileCatalogOptions,
): Promise<CompiledCatalogData> {
  if (!coreRoot) { throw new Error('compileCatalog requires options.coreRoot') }
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) { throw new TypeError('compileCatalog requires a catalog object') }
  const { Catalog, componentMixinLayout, common } = await loadTooling(coreRoot)
  assert.equal(String(catalog.protocolVersion).replace(/^v/, ''), '1.0', 'Precompiled runtime only accepts A2UI 1.0 catalogs')
  const runtimeCatalog = Catalog.fromJson(catalog)
  const referenced = new Set<string>()
  const context: CompileContext = { catalog, common, document: catalog, documentKind: 'catalog', referenced }
  const componentSchemas = [...runtimeCatalog.components]
  const functionSchemas = [...runtimeCatalog.functions]
  const catalogComponents = catalog.components && typeof catalog.components === 'object' && !Array.isArray(catalog.components)
    ? catalog.components as JsonObject
    : {}
  const catalogFunctions = catalog.functions && typeof catalog.functions === 'object' && !Array.isArray(catalog.functions)
    ? catalog.functions as JsonObject
    : {}
  const metadata = compactMetadata([
    ...componentSchemas.map(([, api]) => compileSchemaMetadata(api.schema)),
    ...functionSchemas.map(([, api]) => compileSchemaMetadata(api.schema)),
  ])
  const components = componentSchemas.map(([name, api], index) => ({
    name,
    validator: compileValidatorSchema(componentValidatorSchema(catalogComponents[name] as JsonObject), context, `catalog#/components/${name}`),
    metadata: metadata.roots[index],
    compiledMixinLayout: {
      customKeys: [...componentMixinLayout(api.schema).customKeys],
      schemaKeys: [...componentMixinLayout(api.schema).schemaKeys],
    },
    allowedParents: api.allowedParents,
    allowedChildren: api.allowedChildren,
    entryMetadata: api.metadata,
  }))
  const functions = functionSchemas.map(([name, api], index) => ({
    name,
    validator: compileValidatorSchema(functionArgumentsSchema(catalogFunctions[name] as JsonObject), context, `catalog#/functions/${name}/args`),
    metadata: metadata.roots[componentSchemas.length + index],
    returnType: api.returnType,
    description: api.description,
    allowedCallers: api.allowedCallers,
    requiresUserActivation: api.requiresUserActivation,
  }))
  const definitions = compileDefinitions(catalog, common, referenced)
  return {
    catalog: {
      id: runtimeCatalog.id,
      protocolVersion: '1.0',
    },
    definitions,
    metadataDefinitions: metadata.definitions,
    components,
    functions,
  }
}
