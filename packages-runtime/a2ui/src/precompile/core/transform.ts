import assert from 'node:assert/strict'

function replace(code: string, before: string, after: string, label = before.slice(0, 100)): string {
  assert(code.includes(before), `Pinned source changed near ${label}`)
  return code.replace(before, after)
}

function blockEnd(code: string, brace: number): number {
  assert(brace >= 0, 'Pinned Core block changed')
  let depth = 0
  for (let index = brace; index < code.length; index++) {
    if (code[index] === '{') {
      depth++
    }
    else if (code[index] === '}') {
      depth--
      if (depth === 0) {
        return index + 1
      }
    }
  }
  throw new Error('Unclosed pinned Core block')
}

function removeMethod(code: string, signature: string): string {
  const start = code.indexOf(signature)
  assert(start >= 0, `Pinned method changed: ${signature}`)
  const end = blockEnd(code, code.indexOf('{', start + signature.length))
  return code.slice(0, start) + code.slice(end)
}

function pruneProcessor(code: string): string {
  for (const line of [
    'import { zodToJsonSchema } from \'zod-to-json-schema\';\n',
    'import { exclusiveUnionOverride } from \'../catalog/exclusive_union.js\';\n',
    'import { cleanSchemaNode } from \'../catalog/schema_generator.js\';\n',
    'import { A2uiRpcError, RpcErrorCode, RpcHandler, } from \'../rpc/index.js\';\n',
    'import { DataContext } from \'../resolution/data-context.js\';\n',
  ]) { code = replace(code, line, '') }
  code = replace(code, 'export { STRICT_VALIDATION, RELAXED_VALIDATION, A2uiRpcError, RpcErrorCode };', 'export { STRICT_VALIDATION, RELAXED_VALIDATION };')
  for (const block of [
    `        this.rpc = new RpcHandler({\n            catalogs: this.registeredCatalogs,\n            outboundListener: options?.outboundListener,\n            defaultTimeoutMs: options?.defaultTimeoutMs,\n        });\n`,
    `        this.model.onSurfaceDeleted.subscribe(surfaceId => {\n            this.rpc.cancelSurfaceCalls(surfaceId);\n        });\n`,
    '        this.rpc.dispose();\n',
  ]) { code = replace(code, block, '') }
  for (const signature of [
    '    callAgentFunction(surfaceId, call, options) ',
    '    getRendererCapabilities(options) ',
    '    getClientCapabilities(options) ',
    '    generateInlineCatalog(catalog) ',
    '    generateV09InlineCatalog(catalog, componentEnvelopeRef =',
    '    resolveRpcDataContext(op) ',
  ]) { code = removeMethod(code, signature) }
  code = replace(code, `            case 'agentFunctionResponse':\n                this.rpc.handleAgentFunctionResponse({\n                    version: (op.version ?? '1.0'),\n                    agentFunctionResponse: {\n                        functionCallId: op.functionCallId,\n                        value: op.value,\n                        error: op.error,\n                    },\n                });\n                break;\n            case 'callRendererFunction':\n                break;\n`, `            case 'agentFunctionResponse':\n            case 'callRendererFunction':\n                throw new A2uiValidationError(\`Operation '\${op.type}' is unavailable in the state-only runtime.\`);\n`)
  for (const signature of ['    processOperation(op, context) ', '    async processOperationAsync(op, context) ']) {
    const method = code.indexOf(signature)
    const branch = code.indexOf('        if (op.type === \'callRendererFunction\') {', method)
    assert(method >= 0 && branch >= 0, `Pinned RPC branch changed in ${signature}`)
    const end = blockEnd(code, code.indexOf('{', branch))
    code = `${code.slice(0, branch)
    }        if (op.type === 'callRendererFunction' || op.type === 'agentFunctionResponse') {\n`
    + `            throw new A2uiValidationError(\`Operation '\${op.type}' is unavailable in the state-only runtime.\`);\n`
    + `        }${
      code.slice(end)}`
  }
  const routing = code.indexOf('        // From v1.0, a function the renderer does not implement runs on the agent.')
  const addSurface = code.indexOf('        this.model.addSurface(surface);', routing)
  assert(routing >= 0 && addSurface >= 0, 'Pinned agent routing block changed')
  code = code.slice(0, routing) + code.slice(addSurface)
  assert(!/\b(?:RpcHandler|A2uiRpcError|RpcErrorCode|this\.rpc|zodToJsonSchema|cleanSchemaNode)\b/.test(code), 'RPC or export tooling remains')
  return code
}

function pruneCatalogTypes(code: string): string {
  code = replace(code, 'import { generateValidationSchema } from \'./schema_generator.js\';\n', '')
  code = replace(code, 'import { deepCopyJson, frozenJson, retainedDefs, serializeCatalogDocument, } from \'./schema_serializer.js\';', 'import { frozenJson } from \'@wevu/a2ui-precompiled/runtime-json\';')
  code = replace(code, 'import { V08_CHILD_REF_OPTIONS } from \'../v0_8/standard_defs.js\';\n', '')
  code = replace(code, 'import { V09_CHILD_REF_OPTIONS } from \'../v0_9/standard_defs.js\';\n', '')
  code = removeMethod(code, '    get validationSchema() ')
  code = removeMethod(code, '    get catalogSchema() ')
  code = removeMethod(code, '    toJson() ')
  for (const signature of ['    withEntries(components, functions) ', '    copyWith(options = {}) ', '    derive(options) ', '    rebuild(components, functions, described) ', '    static fromJson(json, protocolVersion, catalogId) ', '    static fromSchema(catalogSchema, protocolVersion) ']) {
    code = removeMethod(code, signature)
  }
  return replace(code, `            const options = isAtLeastVersion(this.protocolVersion, '1.0')\n                ? V10_CHILD_REF_OPTIONS\n                : isAtLeastVersion(this.protocolVersion, '0.9')\n                    ? V09_CHILD_REF_OPTIONS\n                    : V08_CHILD_REF_OPTIONS;`, '            const options = V10_CHILD_REF_OPTIONS;')
}

function pruneFactory(code: string): string {
  code = replace(code, 'import { V0Point8Adapter } from \'./v0_8.js\';\n', '')
  code = replace(code, 'import { V0Point9Adapter } from \'./v0_9.js\';\n', '')
  code = replace(code, '            [\'0.8\', new V0Point8Adapter()],\n', '')
  code = replace(code, '            [\'0.9\', new V0Point9Adapter()],\n', '')
  code = replace(code, '            [\'0.9.1\', new V0Point9Adapter()],\n', '')
  return replace(code, `            if ('beginRendering' in item ||\n                'surfaceUpdate' in item ||\n                'dataModelUpdate' in item ||\n                'deleteSurface' in item) {\n                return this.getAdapter('v0.8');\n            }\n`, '')
}

function transformV1Adapter(code: string): string {
  code = replace(code, 'import { AgentToRendererMessageSchema } from \'../../v1_0/schema/agent-to-renderer.js\';', 'import { StateMessageSchema } from \'@wevu/a2ui-precompiled/wire\';')
  const helperStart = code.indexOf('function assertObjectArgs(')
  const classStart = code.indexOf('/**\n * Protocol version adapter', helperStart)
  assert(helperStart >= 0 && classStart >= 0, 'Pinned v1 RPC helpers changed')
  code = code.slice(0, helperStart) + code.slice(classStart)
  code = replace(code, '        this.schema = AgentToRendererMessageSchema;', '        this.schema = StateMessageSchema;')
  for (const branch of ['        if (\'callRendererFunction\' in msgObj) {', '        if (\'agentFunctionResponse\' in msgObj) {']) {
    const start = code.indexOf(branch)
    assert(start >= 0, `Pinned v1 RPC extraction changed: ${branch}`)
    const end = blockEnd(code, code.indexOf('{', start))
    code = code.slice(0, start) + code.slice(end)
  }
  return code
}

export function transformCoreSource(code: string, name: string): string | null {
  if (name === 'src/processing/message-processor.js') {
    return pruneProcessor(code)
  }
  if (name === 'src/processing/index.js') {
    return replace(code, 'STRICT_VALIDATION, RELAXED_VALIDATION, A2uiRpcError, RpcErrorCode, formatZodIssue, MessageProcessor,', 'STRICT_VALIDATION, RELAXED_VALIDATION, formatZodIssue, MessageProcessor,')
  }
  if (name === 'src/processing/adapters/factory.js') {
    return pruneFactory(code)
  }
  if (name === 'src/processing/adapters/v1_0.js') {
    return transformV1Adapter(code)
  }
  if (name === 'src/catalog/types.js') {
    code = pruneCatalogTypes(code)
    code = replace(code, 'import { z } from \'zod\';', 'import { isSchemaError } from \'@wevu/a2ui-precompiled/schema-runtime\';')
    code = replace(code, 'import { AgentFunction, bindAgentFunctionDefs, isAgentFunction } from \'./agent_function.js\';', 'import { isAgentFunction } from \'./agent_function_brand.js\';')
    code = replace(code, 'import { getDeclaredSchemaKeys, isZodSchema, parseCatalogSchema } from \'./schema_loader.js\';', '')
    code = replace(code, 'export { AgentFunction, isAgentFunction };', 'export { isAgentFunction };')
    code = replace(code, 'const options = isZodSchema(themeSchemaOrOptions)', 'const options = typeof themeSchemaOrOptions?.safeParse === \'function\'')
    const start = code.indexOf('        if (functions.some(isAgentFunction)) {')
    const end = code.indexOf('        this.themeSchema = options.themeSchema;', start)
    assert(start >= 0 && end >= start, 'Pinned Catalog constructor changed')
    code = `${code.slice(0, start)}        if (functions.some(isAgentFunction)) {
            throw new A2uiCatalogError('Remote catalog functions are unavailable in this state runtime.');
        }
        this.functions = new Map(functions.map(fn => [fn.name, fn]));
        this.agentFunctions = new Map();
        this.rendererFunctions = new Map(this.functions);
${code.slice(end)}`
    return replace(code, 'e?.name === \'ZodError\' || e instanceof z.ZodError', 'isSchemaError(e)')
  }
  if (name === 'src/catalog/index.js') {
    return replace(code, 'createFunctionImplementation, AgentFunction, isAgentFunction, Catalog,', 'createFunctionImplementation, isAgentFunction, Catalog,')
  }
  if (name === 'src/catalog/spec_annotations.js') {
    code = replace(code, 'import { z } from \'zod\';\n', '')
    return code.replaceAll('z.ZodType?.prototype?.describe ?? ', '')
  }
  if (name === 'src/catalog/component_envelope.js') {
    code = replace(code, 'import * as CommonTypes from \'../types/common-types.js\';', 'import * as CommonTypes from \'@wevu/a2ui-precompiled/standards\';')
    code = replace(code, 'import * as V09CommonTypes from \'../v0_9/schema/common-types.js\';\n', '')
    code = replace(code, 'import * as V10CommonTypes from \'../v1_0/schema/common-types.js\';\n', '')
    code = replace(code, 'for (const types of [CommonTypes, V09CommonTypes, V10CommonTypes]) {', `for (const types of [CommonTypes, {
    ComponentCommonSchema: CommonTypes.v1ComponentCommonSchema,
    CheckableSchema: CommonTypes.v1CheckableSchema,
    CheckRuleSchema: CommonTypes.v1CheckRuleSchema,
    AccessibilityAttributesSchema: CommonTypes.v1AccessibilityAttributesSchema,
}]) {`)
    return replace(code, 'export function componentMixinLayout(schema) {', 'export function componentMixinLayout(schema) {\n    if (schema?.compiledMixinLayout) return schema.compiledMixinLayout;')
  }
  if (name === 'src/types/helpers.js') {
    const line = code.match(/export const MAX_FUNCTION_CALL_ARGS = [\d_]+;/)?.[0]
    assert(line, 'Pinned helper constant changed')
    return line
  }
  if (name === 'src/v1_0/functions/system_functions.js') {
    code = replace(code, 'import { z } from \'zod\';', 'import { IndexArgsSchema } from \'@wevu/a2ui-precompiled/standards\';')
    code = replace(code, 'import { DataBindingSchema, FunctionCallSchema } from \'../schema/common-types.js\';\n', '')
    return replace(code, 'schema: z.object({\n        \'offset\': z.union([DataBindingSchema, FunctionCallSchema, z.coerce.number()]).optional(),\n    }),', 'schema: IndexArgsSchema,')
  }
  if (name === 'src/resolution/generic-binder.js') {
    return replace(code, '\'../types/common-types.js\'', '\'@wevu/a2ui-precompiled/standards\'')
  }
  if (name === 'src/validation/payload-validator.js') {
    code = replace(code, '\'../types/common-types.js\'', '\'@wevu/a2ui-precompiled/standards\'')
    code = replace(code, 'import { z } from \'zod\';', 'import { unionSchema } from \'@wevu/a2ui-precompiled/schema-runtime\';')
    return replace(code, 'return z.union(schemas);', 'return unionSchema(schemas);')
  }
  if (name === 'src/resolution/data-context.js') {
    code = replace(code, 'import { z } from \'zod\';', 'import { isSchemaError } from \'@wevu/a2ui-precompiled/schema-runtime\';')
    code = code.replace(/current instanceof z\.Zod\w+ \|\|\s*/g, '')
    return replace(code, 'e instanceof z.ZodError ||\n            (typeof e === \'object\' && e !== null && e.name === \'ZodError\')', 'isSchemaError(e) || e?.name === \'ZodError\'')
  }
  if (['src/processing/adapters/base.js', 'src/processing/format-zod-issue.js', 'src/processing/message-error-mapper.js'].includes(name)) {
    code = replace(code, 'import { z } from \'zod\';', 'import { IssueCode, isSchemaError } from \'@wevu/a2ui-precompiled/schema-runtime\';')
    return code.replaceAll('z.ZodIssueCode', 'IssueCode').replace('details instanceof z.ZodError', 'isSchemaError(details)')
  }
  return null
}
