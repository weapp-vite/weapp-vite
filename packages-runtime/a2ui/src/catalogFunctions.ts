import type { Catalog, ComponentApi, FunctionApi } from '@a2ui/web_core/catalog'
import type { A2uiFunctionHandler, A2uiLocale } from './types'
import { createFunctionImplementation } from '@a2ui/web_core/catalog'
import { createBuiltinFunctions } from './standardFunctions'
import { isStandardFunctionCompatible } from './standardFunctionSignatures'

export function bindCatalogFunctions(
  catalog: Pick<Catalog<ComponentApi, FunctionApi>, 'id' | 'functions'>,
  functionImplementations: Readonly<Record<string, A2uiFunctionHandler>> = {},
  locale?: A2uiLocale,
): FunctionApi[] {
  const builtinFunctions = createBuiltinFunctions(locale)
  for (const name of Object.keys(functionImplementations)) {
    if (!catalog.functions.has(name)) {
      throw new TypeError(`catalog '${catalog.id}' 未声明函数 '${name}'。`)
    }
  }
  return [...catalog.functions.values()].map((api) => {
    const hostImplementation = Object.hasOwn(functionImplementations, api.name)
      ? functionImplementations[api.name]
      : undefined
    if (hostImplementation) {
      return createFunctionImplementation(api, args => hostImplementation(args))
    }
    const builtinImplementation = builtinFunctions.get(api.name)
    if (builtinImplementation && isStandardFunctionCompatible(api, builtinImplementation.returnType)) {
      return createFunctionImplementation(api, builtinImplementation.execute)
    }
    return api
  })
}
