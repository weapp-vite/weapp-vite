import type { HeadlessComponentDefinition } from '../../host'
import type { ArtifactSource } from '../../kernel'
import type { HeadlessProjectDescriptor } from '../../project'
import type { MiniProgramEventBinding } from '../../view/eventBinding'
import type { TemplateRenderState } from '../../view/templateRuntime'
import type { WxsModuleBindings } from '../../view/wxs'
import type { HeadlessComponentInstance } from '../componentInstance'
import type { HeadlessModuleLoader } from '../moduleLoader'

export interface DomNodeLike {
  attribs?: Record<string, string>
  children?: DomNodeLike[]
  data?: string
  dataset?: Record<string, unknown>
  name?: string
  parent?: DomNodeLike | null
  type?: string
}

export interface RuntimeRenderScope {
  wxs?: WxsModuleBindings
  alias?: string
  classList?: string[]
  data: Record<string, any>
  dataOwner?: { data: Record<string, any> }
  dataset?: Record<string, unknown>
  eventBindings?: Map<string, MiniProgramEventBinding>
  captureEventBindings?: Map<string, MiniProgramEventBinding>
  getMethod: (methodName: string) => ((...args: any[]) => any) | undefined
  getScopeId: () => string
  genericComponents?: Map<string, string>
  hostId?: string
  hostNode?: DomNodeLike
  listenerScopeId?: string
  id?: string
  ownerScopeId?: string
  slots?: Map<string, RuntimeSlotContent[]>
}

export interface RuntimeSlotContent {
  declarationIndex: number
  instancePath: string
  node: DomNodeLike
  ownerFilePath: string
  ownerJsonPath: string
  scope: RuntimeRenderScope
  templateRenderState: TemplateRenderState<DomNodeLike>
}

export interface RuntimeComponentRegistryEntry {
  definition: HeadlessComponentDefinition
  filePath: string
  templatePath: string
}

export interface RuntimeRenderedPageTree {
  root: DomNodeLike
  wxml: string
}

export interface RuntimeRendererContext {
  artifactSource: ArtifactSource
  changedPageKeys: string[]
  componentCache: Map<string, HeadlessComponentInstance>
  componentScopes: Map<string, RuntimeRenderScope>
  moduleLoader: HeadlessModuleLoader
  project: HeadlessProjectDescriptor
  session: {
    createIntersectionObserver: (scope: any, options?: Record<string, any>) => any
    createMediaQueryObserver: (scope: any) => any
    onComponentEvent?: (event: {
      detail: unknown
      eventName: string
      options: Record<string, any>
      scopeId: string
    }) => void
    requestRender: (callback?: () => void) => void
    selectAllComponentsWithin: (scopeId: string, selector: string) => any[]
    selectComponentWithin: (scopeId: string, selector: string) => any
    selectOwnerComponent: (scopeId: string) => any
  }
}
