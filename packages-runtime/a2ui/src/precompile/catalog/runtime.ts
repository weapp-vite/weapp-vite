/* eslint-disable style/max-statements-per-line -- 轻量校验器的分支保持与编译中间表示一一对应。 */
import type {
  CompiledCatalog,
  CompiledCatalogData,
  CompiledStandards,
  CompiledValidatorNode,
  ExpandedSchemaMetadata,
  SafeParseResult,
  SchemaError,
  SchemaFacade,
  SchemaIssue,
  SchemaParser,
  SchemaType,
  SerializedSchemaMetadata,
} from './types.ts'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return value === undefined || value === null || typeof value !== 'object'
    ? value
    : JSON.parse(JSON.stringify(value)) as T
}

function issue(path: Array<string | number>, code: string, message: string): SchemaIssue {
  return { code, path, message }
}

function zodError(issues: SchemaIssue[]): SchemaError {
  const error = new Error(issues.map(item => item.message).join(', ')) as SchemaError
  error.name = 'ZodError'
  error.issues = issues
  error.errors = issues
  return error
}

function parser(safeParse: (value: unknown) => SafeParseResult): SchemaParser {
  return {
    safeParse,
    parse(value: unknown): unknown {
      const result = safeParse(value)
      if (!result.success) { throw result.error }
      return result.data
    },
  }
}

function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true })
}

function matchesType(type: SchemaType | SchemaType[], value: unknown): boolean {
  if (Array.isArray(type)) { return type.some(item => matchesType(item, value)) }
  switch (type) {
    case 'null': return value === null
    case 'array': return Array.isArray(value)
    case 'object': return isObject(value)
    case 'integer': return Number.isInteger(value)
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'string': return typeof value === 'string'
    case 'boolean': return typeof value === 'boolean'
    default: return false
  }
}

function receivedType(value: unknown): string {
  if (value === null) { return 'null' }
  if (Array.isArray(value)) { return 'array' }
  return typeof value
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function declaredProperties(
  node: CompiledValidatorNode | undefined,
  definitions: Record<string, CompiledValidatorNode>,
  visited = new Set<CompiledValidatorNode>(),
): Set<string> {
  if (!node || visited.has(node)) { return new Set() }
  visited.add(node)
  if (node.kind === 'ref') {
    return declaredProperties(node.target ? definitions[node.target] : undefined, definitions, visited)
  }
  const names = new Set(Object.keys(node.properties ?? {}))
  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    for (const branch of node[keyword] ?? []) {
      for (const name of declaredProperties(branch, definitions, visited)) { names.add(name) }
    }
  }
  return names
}

function prefixIssue(item: SchemaIssue, path: Array<string | number>): SchemaIssue {
  const { unionErrors, dirty, ...fields } = item
  const prefixed: SchemaIssue = { ...fields, path: [...path, ...item.path] }
  if (unionErrors) { prefixed.unionErrors = unionErrors.map(error => zodError(error.issues.map(issue => prefixIssue(issue, path)))) }
  return prefixed
}

function validateNode(
  node: CompiledValidatorNode,
  value: unknown,
  definitions: Record<string, CompiledValidatorNode>,
  path: Array<string | number>,
  issues: SchemaIssue[],
  options: { deferUnevaluated?: boolean } = {},
): unknown {
  if (value === undefined && Object.hasOwn(node, 'defaultValue')) { value = clone(node.defaultValue) }
  if (node.kind === 'standard') {
    if (!node.schema) { throw new Error('Missing precompiled standard schema') }
    const result = node.schema.safeParse(value)
    if (result.success) { return result.data }
    issues.push(...result.error.issues.map(item => prefixIssue(item, path)))
    return value
  }
  if (node.kind === 'any') { return clone(value) }
  if (node.kind === 'never') {
    issues.push(issue(path, 'invalid_value', 'Value is prohibited by the compiled schema'))
    return value
  }
  if (node.kind === 'ref') {
    if (!node.target || !Object.hasOwn(definitions, node.target)) {
      issues.push(issue(path, 'invalid_reference', `Unknown compiled schema reference '${node.target}'`))
      return value
    }
    const target = definitions[node.target]
    if (!target) { throw new Error(`Missing compiled definition ${node.target}`) }
    return validateNode(target, value, definitions, path, issues, options)
  }
  if (node.not) {
    const notIssues: SchemaIssue[] = []
    validateNode(node.not, value, definitions, path, notIssues, options)
    if (notIssues.length === 0) {
      issues.push(issue(path, 'custom', 'Value matched prohibited "not" schema'))
      return value
    }
  }
  if (node.const !== undefined && !same(value, node.const)) {
    issues.push(issue(path, 'invalid_literal', `Expected literal ${JSON.stringify(node.const)}`))
  }
  if (node.enum && !node.enum.some(item => same(item, value))) {
    issues.push({
      code: 'invalid_enum_value',
      options: node.enum,
      received: value,
      path,
      message: `Invalid enum value. Expected ${node.enum.map(String).join(' | ')}, received '${String(value)}'`,
    })
  }
  if (node.type !== undefined && !matchesType(node.type, value)) {
    const expected = Array.isArray(node.type) ? node.type.join(' or ') : node.type
    const received = receivedType(value)
    issues.push({ code: 'invalid_type', expected, received, path, message: `Expected ${expected}, received ${received}` })
    return value
  }

  let parsed = clone(value)
  if (node.allOf) {
    for (const branch of node.allOf) {
      const branchIssues: SchemaIssue[] = []
      const branchValue = validateNode(branch, parsed, definitions, path, branchIssues, { ...options, deferUnevaluated: true })
      issues.push(...branchIssues)
      if (branchIssues.length === 0 && isObject(parsed) && isObject(branchValue)) { parsed = { ...parsed, ...branchValue } }
    }
  }
  for (const keyword of ['anyOf', 'oneOf'] as const) {
    if (!node[keyword]) { continue }
    const branches = node[keyword]
    if (!branches) { continue }
    const matches: unknown[] = []
    const failures: SchemaError[] = []
    let dirty: SchemaIssue[] | undefined
    for (const branch of branches) {
      const branchIssues: SchemaIssue[] = []
      const branchValue = validateNode(branch, value, definitions, path, branchIssues, options)
      if (branchIssues.length === 0) {
        matches.push(branchValue)
      }
      else {
        if (!dirty && branchIssues.every(item => item.dirty)) { dirty = branchIssues }
        failures.push(zodError(branchIssues))
      }
    }
    const valid = keyword === 'anyOf' ? matches.length > 0 : matches.length === 1
    if (!valid && dirty) {
      issues.push(...dirty)
    }
    else if (!valid) {
      const unionIssue = issue(path, 'invalid_union', 'Invalid input')
      unionIssue.unionErrors = failures
      issues.push(unionIssue)
    }
    else {
      parsed = matches[0]
    }
  }
  if (node.type === 'object' && isObject(value)) {
    const objectInput = node.allOf && isObject(parsed) ? parsed : value
    const parsedObject: Record<string, unknown> = {}
    parsed = parsedObject
    const properties = node.properties ?? {}
    for (const [name, schema] of Object.entries(properties)) {
      if (Object.hasOwn(objectInput, name)) {
        const optionalUndefined = objectInput[name] === undefined && !node.required?.includes(name) && !Object.hasOwn(schema, 'defaultValue')
        setOwn(parsedObject, name, optionalUndefined ? undefined : validateNode(schema, objectInput[name], definitions, [...path, name], issues))
      }
      else if (schema.defaultValue !== undefined) {
        setOwn(parsedObject, name, clone(schema.defaultValue))
      }
      else if (node.required?.includes(name)) {
        const before = issues.length
        validateNode(schema, undefined, definitions, [...path, name], issues)
        if (issues.length === before) {
          issues.push({ code: 'custom', path: [...path, name], message: 'Required' })
        }
      }
    }
    const unrecognizedKeys = []
    for (const [name, item] of Object.entries(objectInput)) {
      if (Object.hasOwn(properties, name)) { continue }
      const patterns = (node.patternProperties ?? []).filter(entry => new RegExp(entry.pattern, 'u').test(name))
      if (patterns.length > 0) {
        let next = clone(item)
        for (const entry of patterns) { next = validateNode(entry.schema, next, definitions, [...path, name], issues) }
        setOwn(parsedObject, name, next)
      }
      else if (node.additional === false) {
        unrecognizedKeys.push(name)
      }
      else if (node.additional && node.additional !== true) {
        setOwn(parsedObject, name, validateNode(node.additional, item, definitions, [...path, name], issues))
      }
      else if (node.unevaluated === false && !options.deferUnevaluated && !declaredProperties(node, definitions).has(name)) {
        unrecognizedKeys.push(name)
      }
      else if (node.unevaluated && node.unevaluated !== true && !declaredProperties(node, definitions).has(name)) {
        setOwn(parsedObject, name, validateNode(node.unevaluated, item, definitions, [...path, name], issues))
      }
      else {
        setOwn(parsedObject, name, clone(item))
      }
    }
    if (unrecognizedKeys.length > 0) {
      issues.push({
        code: 'unrecognized_keys',
        keys: unrecognizedKeys,
        path,
        message: `Unrecognized key(s) in object: ${unrecognizedKeys.map(key => `'${key}'`).join(', ')}`,
      })
    }
    if (node.propertyNames) {
      for (const name of Object.keys(objectInput)) { validateNode(node.propertyNames, name, definitions, [...path, name], issues) }
    }
  }
  if (node.requiredAny && isObject(value) && !node.requiredAny.some(group => group.every(key => value[key] !== undefined))) {
    const label = node.requiredAny.map(group => group.map(key => `'${key}'`).join('+')).join(', ')
    issues.push(issue(path, 'custom', `At least one of ${label} must be provided.`))
  }
  if (node.type === 'array' && Array.isArray(value)) {
    if (node.minItems !== undefined && value.length < node.minItems) { issues.push(issue(path, 'too_small', `Expected at least ${node.minItems} items`)) }
    if (node.maxItems !== undefined && value.length > node.maxItems) { issues.push(issue(path, 'too_big', `Expected at most ${node.maxItems} items`)) }
    const items = node.items
    parsed = items ? value.map((item, index) => validateNode(items, item, definitions, [...path, index], issues)) : clone(value)
  }
  if (typeof value === 'string') {
    if (node.minLength !== undefined && value.length < node.minLength) { issues.push(issue(path, 'too_small', `Expected at least ${node.minLength} characters`)) }
    if (node.maxLength !== undefined && value.length > node.maxLength) { issues.push(issue(path, 'too_big', `Expected at most ${node.maxLength} characters`)) }
    if (node.pattern !== undefined && !new RegExp(node.pattern).test(value)) { issues.push(issue(path, 'invalid_string', `Value does not match ${node.pattern}`)) }
    if (node.format === 'uri' && (value.trim().length === 0 || /\s/.test(value.trim()))) {
      issues.push({ ...issue(path, 'custom', 'Invalid URI'), dirty: true })
    }
  }
  if (typeof value === 'number') {
    if (node.minimum !== undefined && value < node.minimum) { issues.push(issue(path, 'too_small', `Expected number >= ${node.minimum}`)) }
    if (node.maximum !== undefined && value > node.maximum) { issues.push(issue(path, 'too_big', `Expected number <= ${node.maximum}`)) }
  }
  return parsed
}

export function createCompiledValidator(
  root: CompiledValidatorNode,
  definitions: Record<string, CompiledValidatorNode>,
): SchemaParser {
  return parser((value: unknown) => {
    const issues: SchemaIssue[] = []
    const data = validateNode(root, value, definitions, [], issues)
    return issues.length === 0 ? { success: true, data } : { success: false, error: zodError(issues) }
  })
}

function metadataSafeParse(node: ExpandedSchemaMetadata, value: unknown): SafeParseResult {
  const issues: SchemaIssue[] = []
  const visit = (
    current: ExpandedSchemaMetadata,
    item: unknown,
    path: Array<string | number>,
  ): unknown => {
    switch (current.typeName) {
      case 'ZodOptional':
        return item === undefined ? undefined : visit(current.innerType!, item, path)
      case 'ZodNullable':
        return item === null ? null : visit(current.innerType!, item, path)
      case 'ZodDefault':
        return item === undefined ? clone(current.defaultValue) : visit(current.innerType!, item, path)
      case 'ZodEffects':
        return visit(current.schema!, item, path)
      case 'ZodPipeline':
        return visit(current.out!, visit(current.in!, item, path), path)
      case 'ZodUnion': {
        const matches: unknown[] = []
        const failures: SchemaIssue[][] = []
        for (const option of current.options ?? []) {
          const checkpoint = issues.length
          const parsed = visit(option, item, path)
          if (issues.length === checkpoint) {
            matches.push(parsed)
          }
          else { failures.push(issues.splice(checkpoint)) }
        }
        if (matches.length === 0) { issues.push({ code: 'invalid_union', unionErrors: failures.map(zodError), path, message: 'Invalid input' }) }
        return matches[0]
      }
      case 'ZodIntersection': {
        const left = visit(current.left!, item, path)
        const right = visit(current.right!, item, path)
        return isObject(left) && isObject(right) ? { ...left, ...right } : right
      }
      case 'ZodObject': {
        if (!isObject(item)) {
          issues.push({ code: 'invalid_type', expected: 'object', received: Array.isArray(item) ? 'array' : typeof item, path, message: `Expected object, received ${typeof item}` })
          return item
        }
        const result = {}
        for (const [name, child] of Object.entries(current.shape ?? {})) {
          const parsed = visit(child, item[name], [...path, name])
          if (parsed !== undefined) { setOwn(result, name, parsed) }
        }
        const extra = Object.keys(item).filter(name => !Object.hasOwn(current.shape ?? {}, name))
        if (current.unknownKeys === 'strict' && extra.length > 0) { issues.push({ code: 'unrecognized_keys', keys: extra, path, message: `Unrecognized key(s) in object: ${extra.map(key => `'${key}'`).join(', ')}` }) }
        if (current.unknownKeys !== 'strip') {
          for (const name of extra) { setOwn(result, name, clone(item[name])) }
        }
        return result
      }
      case 'ZodArray':
        if (!Array.isArray(item)) {
          issues.push({ code: 'invalid_type', expected: 'array', received: typeof item, path, message: 'Expected array' })
          return item
        }
        return item.map((value, index) => visit(current.type!, value, [...path, index]))
      case 'ZodRecord': {
        if (!isObject(item)) {
          issues.push({ code: 'invalid_type', expected: 'object', received: typeof item, path, message: 'Expected object' })
          return item
        }
        const result = {}
        for (const [name, value] of Object.entries(item)) { setOwn(result, name, visit(current.valueType!, value, [...path, name])) }
        return result
      }
      case 'ZodString':
        if (typeof item !== 'string') { issues.push({ code: 'invalid_type', expected: 'string', received: typeof item, path, message: 'Expected string' }) }
        return item
      case 'ZodNumber':
        if (typeof item !== 'number' || !Number.isFinite(item)) { issues.push({ code: 'invalid_type', expected: 'number', received: typeof item, path, message: 'Expected number' }) }
        return item
      case 'ZodBoolean':
        if (typeof item !== 'boolean') { issues.push({ code: 'invalid_type', expected: 'boolean', received: typeof item, path, message: 'Expected boolean' }) }
        return item
      case 'ZodLiteral':
        if (!same(item, current.value)) { issues.push({ code: 'invalid_literal', expected: current.value, path, message: 'Invalid literal value' }) }
        return item
      case 'ZodEnum':
        if (!(current.values ?? []).includes(item)) { issues.push({ code: 'invalid_enum_value', options: current.values, path, message: 'Invalid enum value' }) }
        return item
      case 'ZodAny':
      case 'ZodUnknown':
        return clone(item)
      case 'ZodNever':
        issues.push({ code: 'invalid_type', expected: 'never', received: receivedType(item), path, message: 'Expected never' })
        return item
      default:
        issues.push({ code: 'custom', path, message: `Unsupported compiled metadata node '${current.typeName}'` })
        return item
    }
  }
  const data = visit(node, value, [])
  return issues.length === 0 ? { success: true, data } : { success: false, error: zodError(issues) }
}

function hydrateNode(
  node: ExpandedSchemaMetadata,
  cache: Map<ExpandedSchemaMetadata, SchemaFacade>,
): SchemaFacade {
  const cached = cache.get(node)
  if (cached) { return cached }
  const schema = {} as SchemaFacade
  cache.set(node, schema)
  const def: SchemaFacade['_def'] = {
    typeName: node.typeName,
    description: node.description,
    a2uiChildRef: node.a2uiChildRef,
  }
  schema._def = def
  schema.description = node.description
  if (node.shape) {
    const shape = Object.fromEntries(Object.entries(node.shape).map(([key, child]) => [key, hydrateNode(child, cache)]))
    def.shape = () => shape
    schema.shape = shape
  }
  if (node.innerType) { def.innerType = hydrateNode(node.innerType, cache) }
  if (node.schema) { def.schema = hydrateNode(node.schema, cache) }
  if (node.type) {
    const element = hydrateNode(node.type, cache)
    def.type = element
    schema.element = element
  }
  if (node.valueType) {
    const valueSchema = hydrateNode(node.valueType, cache)
    def.valueType = valueSchema
    schema.valueSchema = valueSchema
  }
  if (node.keyType) { def.keyType = hydrateNode(node.keyType, cache) }
  if (node.catchall) { def.catchall = hydrateNode(node.catchall, cache) }
  if (node.left) { def.left = hydrateNode(node.left, cache) }
  if (node.right) { def.right = hydrateNode(node.right, cache) }
  if (node.in) { def.in = hydrateNode(node.in, cache) }
  if (node.out) { def.out = hydrateNode(node.out, cache) }
  if (node.options) {
    def.options = node.options.map(item => hydrateNode(item, cache))
    schema.options = def.options
  }
  if (node.value !== undefined) { def.value = clone(node.value) }
  if (node.values !== undefined) { def.values = clone(node.values) }
  if (node.defaultValue !== undefined) { def.defaultValue = () => clone(node.defaultValue) }
  if (node.effectType) { def.effect = { type: node.effectType } }
  if (node.unknownKeys) { def.unknownKeys = node.unknownKeys }
  if (node.checks) { def.checks = clone(node.checks) }
  schema.unwrap = () => def.innerType ?? def.schema ?? schema
  Object.assign(schema, parser(value => metadataSafeParse(node, value)))
  return schema
}

function hydrateSchemaMetadata(
  metadata: number | ExpandedSchemaMetadata,
  validatorRoot: CompiledValidatorNode,
  definitions: Record<string, CompiledValidatorNode>,
  metadataDefinitions?: SerializedSchemaMetadata[],
): SchemaFacade {
  const table = metadataDefinitions ?? []
  const root = typeof metadata === 'number' ? table[metadata] : metadata
  if (!root) { throw new Error('Missing compiled schema metadata') }
  const expandedCache = new Map<SerializedSchemaMetadata, ExpandedSchemaMetadata>()
  function expand(nodeOrId: number | SerializedSchemaMetadata): ExpandedSchemaMetadata {
    const node = typeof nodeOrId === 'number' ? table[nodeOrId] : nodeOrId
    if (!node) { throw new Error(`Missing compiled schema metadata node ${nodeOrId}`) }
    const cached = expandedCache.get(node)
    if (cached) { return cached }
    const expanded = { ...node } as unknown as ExpandedSchemaMetadata
    expandedCache.set(node, expanded)
    if (node.shape) { expanded.shape = Object.fromEntries(Object.entries(node.shape).map(([key, child]) => [key, expand(child)])) }
    const childKeys = ['innerType', 'schema', 'type', 'valueType', 'keyType', 'left', 'right', 'in', 'out', 'catchall'] as const
    for (const key of childKeys) {
      const child = node[key]
      if (child !== undefined) { expanded[key] = expand(child) }
    }
    if (node.options) { expanded.options = node.options.map(expand) }
    return expanded
  }
  const expandedRoot = typeof metadata === 'number' ? expand(metadata) : metadata
  const schema = hydrateNode(expandedRoot, new Map())
  Object.assign(schema, createCompiledValidator(validatorRoot, definitions))
  return schema
}

export function createCompiledCatalog(
  data: CompiledCatalogData,
  standards: CompiledStandards = {},
): CompiledCatalog {
  const definitions = Object.fromEntries(Object.entries(data.definitions).map(([key, node]) => {
    if (node.kind !== 'standard') { return [key, node] }
    const name = node.name
    if (!name || !Object.hasOwn(standards, name)) { throw new Error(`Missing precompiled standard ${name ?? '(unnamed)'}`) }
    return [key, { ...node, schema: standards[name] }]
  }))
  const components = new Map(data.components.map(component => [component.name, {
    name: component.name,
    schema: hydrateSchemaMetadata(component.metadata, component.validator, definitions, data.metadataDefinitions),
    allowedParents: component.allowedParents,
    allowedChildren: component.allowedChildren,
    metadata: component.entryMetadata,
    compiledMixinLayout: {
      customKeys: new Set(component.compiledMixinLayout.customKeys),
      schemaKeys: new Map(component.compiledMixinLayout.schemaKeys),
    },
  }]))
  const functions = new Map(data.functions.map(fn => [fn.name, {
    name: fn.name,
    schema: hydrateSchemaMetadata(fn.metadata, fn.validator, definitions, data.metadataDefinitions),
    returnType: fn.returnType,
    description: fn.description,
    allowedCallers: fn.allowedCallers,
    requiresUserActivation: fn.requiresUserActivation,
  }]))
  return { ...data.catalog, components, functions }
}
