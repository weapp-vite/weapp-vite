/* eslint-disable style/max-statements-per-line -- schema facade 的节点解释器按序列化节点类型直接映射。 */
import type {
  RefinementFunction,
  RuntimeSchema,
  RuntimeSchemaDefinition,
  SafeParseResult,
  SchemaErrorLike,
  SchemaIssue,
  SchemaParser,
  SchemaPath,
  SerializedSchemaDefinition,
  ValidationFunction,
} from './schemaTypes.ts'

export const IssueCode = Object.freeze({
  invalid_type: 'invalid_type',
  invalid_union: 'invalid_union',
  invalid_enum_value: 'invalid_enum_value',
  unrecognized_keys: 'unrecognized_keys',
  custom: 'custom',
} as const)

export class SchemaError extends Error implements SchemaErrorLike {
  readonly issues: SchemaIssue[]
  readonly errors: SchemaIssue[]

  constructor(issues: SchemaIssue[]) {
    super(JSON.stringify(issues, null, 2))
    this.name = 'ZodError'
    this.issues = issues
    this.errors = issues
  }
}

export function isSchemaError(error: unknown): error is SchemaErrorLike {
  return error instanceof Error
    && error.name === 'ZodError'
    && 'issues' in error
    && Array.isArray(error.issues)
}

export function createSchema(def: RuntimeSchemaDefinition, validate: ValidationFunction): RuntimeSchema {
  const schema: RuntimeSchema = {
    _def: def,
    get description() { return def.description },
    get shape() { return def.shape?.() },
    get element() { return def.type },
    get options() { return def.options },
    get valueSchema() { return def.valueType },
    unwrap() { return def.innerType },
    safeParse(value: unknown): SafeParseResult {
      const issues: SchemaIssue[] = []
      const data = validate(value, [], issues)
      return issues.length
        ? { success: false, error: new SchemaError(issues) }
        : { success: true, data }
    },
    parse(value: unknown): unknown {
      const result = this.safeParse(value)
      if (!result.success) { throw result.error }
      return result.data
    },
    optional(): RuntimeSchema {
      return createSchema({ typeName: 'ZodOptional', innerType: schema }, (value, path, issues) =>
        value === undefined ? value : validate(value, path, issues))
    },
  }
  return schema
}

export interface UnionSchema extends SchemaParser {
  _def: { typeName: 'ZodUnion', options: SchemaParser[] }
  options: SchemaParser[]
}

export function unionSchema(options: SchemaParser[]): UnionSchema {
  return {
    _def: { typeName: 'ZodUnion', options },
    options,
    safeParse(value: unknown): SafeParseResult {
      const unionErrors: SchemaErrorLike[] = []
      for (const schema of options) {
        const result = schema.safeParse(value)
        if (result.success) { return result }
        unionErrors.push(result.error)
      }
      return { success: false, error: new SchemaError([{ code: 'invalid_union', path: [], message: 'Invalid input', unionErrors }]) }
    },
  }
}

function typeOf(value: unknown): string {
  if (value === null) { return 'null' }
  if (Array.isArray(value)) { return 'array' }
  if (Number.isNaN(value)) { return 'nan' }
  if (value instanceof Date) { return 'date' }
  if (value instanceof Map) { return 'map' }
  if (value instanceof Set) { return 'set' }
  if (typeof value === 'object' && value !== null
    && 'then' in value && typeof value.then === 'function'
    && 'catch' in value && typeof value.catch === 'function') { return 'promise' }
  return typeof value
}

function invalidType(value: unknown, expected: string, path: SchemaPath, issues: SchemaIssue[]): undefined {
  const received = typeOf(value)
  issues.push({ code: 'invalid_type', expected, received, path, message: received === 'undefined' ? 'Required' : `Expected ${expected}, received ${received}` })
}

function flag(path: SchemaPath, issues: SchemaIssue[], data: Omit<SchemaIssue, 'path'>): undefined {
  issues.push({ ...data, path })
  return undefined
}

function setOwn(output: Record<string, unknown>, key: string, value: unknown): void {
  // Match Core's parser for prototype keys.
  if (key !== '__proto__') { Object.defineProperty(output, key, { value, writable: true, enumerable: true, configurable: true }) }
}

function parseUnion(parsers: ValidationFunction[], value: unknown, path: SchemaPath, issues: SchemaIssue[]): unknown {
  const unionErrors: SchemaErrorLike[] = []
  let dirty: { branch: SchemaIssue[], output: unknown } | undefined
  for (const parse of parsers) {
    const branch: SchemaIssue[] = []
    const output = parse(value, path, branch)
    if (!branch.length) { return output }
    if (branch.every(issue => issue.dirty)) { dirty ??= { branch, output } }
    unionErrors.push(new SchemaError(branch))
  }
  if (dirty) {
    issues.push(...dirty.branch)
    return dirty.output
  }
  flag(path, issues, { code: 'invalid_union', unionErrors, message: 'Invalid input' })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mergeIntersection(left: unknown, right: unknown): { value: unknown } | undefined {
  if (left === right) { return { value: left } }
  if (Array.isArray(left) && Array.isArray(right) && left.length === right.length) {
    const items = left.map((value, index) => mergeIntersection(value, right[index]))
    return items.every((item): item is { value: unknown } => item !== undefined)
      ? { value: items.map(item => item.value) }
      : undefined
  }
  if (!isRecord(left) || !isRecord(right)) { return undefined }
  const output = { ...left, ...right }
  for (const key of Object.keys(left)) {
    if (!Object.hasOwn(right, key)) { continue }
    const item = mergeIntersection(left[key], right[key])
    if (!item) { return undefined }
    setOwn(output, key, item.value)
  }
  return { value: output }
}

export function prepareStandardSchemas(
  definitions: SerializedSchemaDefinition[],
  refinements: Record<string, RefinementFunction>,
): RuntimeSchema[] {
  function parse(id: number, value: unknown, path: SchemaPath, issues: SchemaIssue[]): unknown {
    const def = definitions[id]
    if (!def) { throw new Error(`Unknown compiled standard schema ${id}`) }
    const next = (child: number | undefined, input = value, at = path, errors = issues): unknown => {
      if (child === undefined) { throw new Error(`Missing child schema for ${def.typeName}`) }
      return parse(child, input, at, errors)
    }
    switch (def.typeName) {
      case 'ZodAny':
      case 'ZodUnknown': return value
      case 'ZodNever': return invalidType(value, 'never', path, issues)
      case 'ZodString':
      case 'ZodNumber':
      case 'ZodBoolean': {
        if (def.coerce) { value = Number(value) }
        const expected = def.typeName.slice(3).toLowerCase()
        if (typeOf(value) !== expected) { return invalidType(value, expected, path, issues) }
        return value
      }
      case 'ZodLiteral':
        if (value !== def.value) { return flag(path, issues, { code: 'invalid_literal', expected: def.value, received: value, message: `Invalid literal value, expected ${JSON.stringify(def.value)}` }) }
        return value
      case 'ZodEnum': {
        const values = def.values ?? []
        if (typeof value !== 'string') { return invalidType(value, values.map(item => `'${item}'`).join(' | '), path, issues) }
        if (!values.includes(value)) { return flag(path, issues, { code: 'invalid_enum_value', options: values, received: value, message: `Invalid enum value. Expected ${values.map(item => `'${item}'`).join(' | ')}, received '${value}'` }) }
        return value
      }
      case 'ZodOptional': return value === undefined ? value : next(def.innerType)
      case 'ZodNullable': return value === null ? value : next(def.innerType)
      case 'ZodDefault': return next(def.innerType, value === undefined ? def.default : value)
      case 'ZodLazy': return next(def.target)
      case 'ZodUnion': return parseUnion((def.options ?? []).map(child => (input, at, errors) => parse(child, input, at, errors)), value, path, issues)
      case 'ZodIntersection': {
        const count = issues.length
        const left = next(def.left)
        const right = next(def.right)
        if (issues.slice(count).some(issue => !issue.dirty)) { return }
        const result = mergeIntersection(left, right)
        if (!result) { return flag(path, issues, { code: 'invalid_intersection_types', message: 'Intersection results could not be merged' }) }
        return result.value
      }
      case 'ZodArray': {
        if (!Array.isArray(value)) { return invalidType(value, 'array', path, issues) }
        return Array.from(value, (item, index) => next(def.type, item, [...path, index], issues))
      }
      case 'ZodRecord':
      case 'ZodObject': {
        if (!isRecord(value)) { return invalidType(value, 'object', path, issues) }
        const output: Record<string, unknown> = {}
        if (def.typeName === 'ZodRecord') {
          for (const key in value) {
            const parsedKey = next(def.keyType, key, [...path, key], issues)
            const parsedValue = next(def.valueType, value[key], [...path, key], issues)
            if (typeof parsedKey === 'string') { setOwn(output, parsedKey, parsedValue) }
          }
          return output
        }
        const shape = def.shape ?? {}
        for (const [key, child] of Object.entries(shape)) {
          const parsed = parse(child, value[key], [...path, key], issues)
          if (parsed !== undefined || key in value) { setOwn(output, key, parsed) }
        }
        const extra = []
        for (const key in value) {
          if (Object.hasOwn(shape, key)) { continue }
          if (def.catchall !== undefined && definitions[def.catchall]?.typeName !== 'ZodNever') { setOwn(output, key, parse(def.catchall, value[key], [...path, key], issues)) }
          else if (def.unknownKeys === 'passthrough') { setOwn(output, key, value[key]) }
          else if (def.unknownKeys === 'strict') { extra.push(key) }
        }
        if (extra.length) {
          flag(path, issues, {
            code: 'unrecognized_keys',
            keys: extra,
            dirty: true,
            message: `Unrecognized key(s) in object: ${extra.map(key => `'${key}'`).join(', ')}`,
          })
        }
        return output
      }
      case 'ZodEffects': {
        const count = issues.length
        const output = next(def.schema)
        if (issues.slice(count).every(issue => issue.dirty)) {
          const refinement = def.refinement && refinements[def.refinement]
          if (!refinement) { throw new Error(`Unknown compiled refinement ${def.refinement ?? '(missing)'}`) }
          refinement(output, (item) => {
            const { path: issuePath = [], code = 'custom', message = 'Invalid input', ...fields } = item
            flag([...path, ...issuePath], issues, { ...fields, code, message, dirty: true })
          })
        }
        return output
      }
      default: throw new Error(`Unknown compiled standard schema ${def.typeName}`)
    }
  }

  const schemas = definitions.map((_def, id) => createSchema({}, (value, path, issues) => parse(id, value, path, issues)))
  for (const [id, descriptor] of definitions.entries()) {
    const schema = schemas[id]
    if (!schema) { throw new Error(`Missing runtime schema ${id}`) }
    const def = schema._def
    const { shape, options, target, default: fallback, ...rest } = descriptor
    Object.assign(def, rest)
    for (const key of ['type', 'innerType', 'schema', 'keyType', 'valueType', 'catchall', 'left', 'right']) {
      const reference = descriptor[key]
      if (typeof reference === 'number') { def[key] = schemas[reference] }
    }
    if (shape) { def.shape = () => Object.fromEntries(Object.entries(shape).map(([key, child]) => [key, schemas[child]])) }
    if (options) { def.options = options.map(child => schemas[child]) }
    if (target !== undefined) { def.getter = () => schemas[target] }
    if (Object.hasOwn(descriptor, 'default')) { def.defaultValue = () => fallback }
    if (def.typeName === 'ZodEffects') { def.effect = { type: 'refinement' } }
  }
  return schemas
}
