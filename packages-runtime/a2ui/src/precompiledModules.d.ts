declare module '@wevu/a2ui-precompiled/catalogs' {
  import type { ComponentApi, FunctionApi } from '@a2ui/web_core/catalog'

  export function loadCatalog(id: string): {
    id: string
    protocolVersion: '1.0'
    components: ReadonlyMap<string, ComponentApi>
    functions: Map<string, FunctionApi>
  }
}
