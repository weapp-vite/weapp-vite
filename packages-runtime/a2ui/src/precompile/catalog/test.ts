/* eslint-disable style/max-statements-per-line -- 差分测试集中表达成对的完整 Core 与预编译断言。 */
import type {
  JsonObject,
  SchemaFacade,
  SchemaIssue,
} from './types.ts'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { compileCatalog } from './compiler.ts'
import { createCompiledCatalog } from './runtime.ts'

interface BaselineComponentApi {
  schema: SchemaFacade
  allowedParents?: string[]
  allowedChildren?: string[]
}

interface BaselineFunctionApi {
  schema: SchemaFacade
  returnType?: string
  requiresUserActivation?: boolean
}

interface BaselineCatalog {
  components: Map<string, BaselineComponentApi>
  functions: Map<string, BaselineFunctionApi>
}

function requiredEntry<T>(map: Map<string, T>, name: string): T {
  const entry = map.get(name)
  if (!entry) { throw new Error(`Missing catalog entry ${name}`) }
  return entry
}

async function main() {
  const [coreRootArg, catalogPathArg, examplesRootArg] = process.argv.slice(2)
  if (!coreRootArg || !catalogPathArg || !examplesRootArg) {
    throw new Error('Usage: node test.ts <core-root> <basic-catalog.json> <examples-directory>')
  }
  const coreRoot = resolve(coreRootArg)
  const catalogPath = resolve(catalogPathArg)
  const examplesRoot = resolve(examplesRootArg)
  const authored = JSON.parse(await readFile(catalogPath, 'utf8')) as JsonObject
  const catalogModule = await import(pathToFileURL(resolve(coreRoot, 'src/catalog/index.js')).href)
  const envelopeModule = await import(pathToFileURL(resolve(coreRoot, 'src/catalog/component_envelope.js')).href)
  const formatterModule = await import(pathToFileURL(resolve(coreRoot, 'src/processing/format-zod-issue.js')).href)
  const resolutionModule = await import(pathToFileURL(resolve(coreRoot, 'src/resolution/index.js')).href)
  const standardModule = await import(pathToFileURL(resolve(coreRoot, 'src/v1_0/standard_defs.js')).href)
  const Catalog = catalogModule.Catalog as { fromJson: (catalog: JsonObject) => BaselineCatalog }
  const componentMixinLayout = envelopeModule.componentMixinLayout as (schema: SchemaFacade) => {
    customKeys: Set<string>
    schemaKeys: Map<string, string>
  }
  const formatZodIssue = formatterModule.formatZodIssue as (issue: SchemaIssue) => string
  const extractRefFields = resolutionModule.extractRefFields as (schema: SchemaFacade, options: unknown) => unknown
  const getKnownSchemaKeys = resolutionModule.getKnownSchemaKeys as (schema: SchemaFacade) => unknown
  const scrapeComponentBehavior = resolutionModule.scrapeComponentBehavior as (schema: SchemaFacade, options: unknown) => unknown
  const V10_CHILD_REF_OPTIONS = standardModule.V10_CHILD_REF_OPTIONS as unknown
  const full = Catalog.fromJson(authored)
  const compiledData = await compileCatalog(authored, { coreRoot })
  const compiled = createCompiledCatalog(compiledData)

  function componentProperties(component: Record<string, unknown>): Record<string, unknown> {
    const properties = { ...component }
    delete properties.id
    delete properties.component
    for (const key of Object.keys(properties)) {
      if (key.startsWith('@')) { delete properties[key] }
    }
    return properties
  }

  const componentCases: Array<[string, Record<string, unknown>]> = []
  for (const file of await readdir(examplesRoot)) {
    const value = JSON.parse(await readFile(resolve(examplesRoot, file), 'utf8')) as unknown
    const visit = (item: unknown): void => {
      if (Array.isArray(item)) {
        item.forEach(visit)
      }
      else if (item && typeof item === 'object') {
        const object = item as Record<string, unknown>
        if (typeof object.component === 'string') { componentCases.push([object.component, componentProperties(object)]) }
        Object.values(item).forEach(visit)
      }
    }
    visit(value)
  }
  assert.equal(new Set(componentCases.map(([name]) => name)).size, Object.keys(authored.components as JsonObject).length)

  function compareSchema(name: string, baseline: SchemaFacade, candidate: SchemaFacade, value: unknown): void {
    const expected = baseline.safeParse(value)
    const actual = candidate.safeParse(value)
    assert.equal(actual.success, expected.success, `${name}: acceptance differs for ${JSON.stringify(value)}`)
    if (expected.success && actual.success) {
      assert.deepEqual(actual.data, expected.data, `${name}: parsed output differs`)
    }
    else if (!expected.success && !actual.success) {
      assert.equal(
        actual.error.issues.map(formatZodIssue).join(', '),
        expected.error.issues.map(formatZodIssue).join(', '),
        `${name}: formatted errors differ`,
      )
    }
  }

  for (const [name, value] of componentCases) {
    compareSchema(name, requiredEntry(full.components, name).schema, requiredEntry(compiled.components, name).schema, value)
  }
  for (const [name, value] of new Map(componentCases)) {
    compareSchema(
      `${name}/unknown-property`,
      requiredEntry(full.components, name).schema,
      requiredEntry(compiled.components, name).schema,
      { ...value, __invalidProperty: true },
    )
  }

  const validFunctionArgs = {
    required: { value: 'x' },
    regex: { value: 'x', pattern: 'x' },
    length: { value: 'x', min: 1 },
    numeric: { value: 1, min: 0 },
    email: { value: 'a@b.com' },
    formatString: { value: 'x' },
    formatNumber: { value: 1 },
    formatCurrency: { value: 1, currency: 'USD' },
    formatDate: { value: '2020-01-01', format: 'yyyy' },
    pluralize: { value: 1, one: 'item', other: 'items' },
    openUrl: { url: 'https://example.com' },
    and: { values: [true, false] },
    or: { values: [true, false] },
    not: { value: true },
  }
  const invalidFunctionArgs = {
    required: {},
    regex: { value: 'x' },
    length: { value: 'x' },
    numeric: { value: 1 },
    email: { value: 1 },
    formatString: {},
    formatNumber: { value: 'x' },
    formatCurrency: { value: 1 },
    formatDate: { value: 'x' },
    pluralize: { value: 1 },
    openUrl: { url: 'bad url' },
    and: { values: 'x' },
    or: {},
    not: {},
  }
  assert.deepEqual(Object.keys(validFunctionArgs).sort(), [...full.functions.keys()].sort())
  for (const [name, value] of Object.entries(validFunctionArgs)) {
    compareSchema(name, requiredEntry(full.functions, name).schema, requiredEntry(compiled.functions, name).schema, value)
  }
  for (const [name, value] of Object.entries(invalidFunctionArgs)) {
    compareSchema(`${name}/invalid`, requiredEntry(full.functions, name).schema, requiredEntry(compiled.functions, name).schema, value)
  }

  for (const [name, api] of full.components) {
    const candidate = requiredEntry(compiled.components, name)
    assert.equal(candidate.schema._def.typeName, api.schema._def.typeName, `${name}: root schema type`)
    assert.deepEqual(candidate.allowedParents, api.allowedParents, `${name}: allowedParents`)
    assert.deepEqual(candidate.allowedChildren, api.allowedChildren, `${name}: allowedChildren`)
    assert.deepEqual(
      candidate.compiledMixinLayout,
      componentMixinLayout(api.schema),
      `${name}: component mixin layout`,
    )
    assert.deepEqual(
      extractRefFields(candidate.schema, V10_CHILD_REF_OPTIONS),
      extractRefFields(api.schema, V10_CHILD_REF_OPTIONS),
      `${name}: child and nested slot fields`,
    )
    assert.deepEqual(
      scrapeComponentBehavior(candidate.schema, V10_CHILD_REF_OPTIONS),
      scrapeComponentBehavior(api.schema, V10_CHILD_REF_OPTIONS),
      `${name}: binding behavior`,
    )
    assert.deepEqual(
      getKnownSchemaKeys(candidate.schema),
      getKnownSchemaKeys(api.schema),
      `${name}: known component keys`,
    )
  }
  for (const [name, api] of full.functions) {
    const candidate = requiredEntry(compiled.functions, name)
    assert.equal(candidate.schema._def.typeName, api.schema._def.typeName, `${name}: function schema type`)
    assert.equal(candidate.returnType, api.returnType, `${name}: returnType`)
    assert.equal(candidate.requiresUserActivation, api.requiresUserActivation, `${name}: user activation`)
    assert.deepEqual(
      getKnownSchemaKeys(candidate.schema),
      getKnownSchemaKeys(api.schema),
      `${name}: known function arguments`,
    )
  }

  await assert.rejects(
    compileCatalog({ ...authored, protocolVersion: '0.9' }, { coreRoot }),
    /only accepts A2UI 1.0/,
  )
  const unsupported = structuredClone(authored)
  const unsupportedComponents = unsupported.components as Record<string, {
    properties: Record<string, unknown>
  }>
  unsupportedComponents.Text!.properties.text = { type: 'string', contentEncoding: 'base64' }
  await assert.rejects(
    compileCatalog(unsupported, { coreRoot }),
    /Unsupported JSON Schema keyword 'contentEncoding'/,
  )
  assert.throws(
    () => requiredEntry(compiled.components, 'Text').schema.parse({ text: 123 }),
    (error: unknown) => error instanceof Error && error.name === 'ZodError'
      && Array.isArray((error as Error & { issues?: unknown }).issues),
  )

  process.stdout.write(`${JSON.stringify({
    status: 'passed',
    components: full.components.size,
    componentExamples: componentCases.length,
    componentUnknownPropertyCases: new Set(componentCases.map(([name]) => name)).size,
    functions: full.functions.size,
    functionCases: Object.keys(validFunctionArgs).length + Object.keys(invalidFunctionArgs).length,
    bindingSignatures: full.components.size,
    definitions: Object.keys(compiledData.definitions).length,
  })}\n`)
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exitCode = 1
})
