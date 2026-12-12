import type { ComponentRuntimeState } from './state'
import type {
  ComponentOptions,
  ComponentPublicInstance,
  PageLifetimeInvocation,
} from './types'

export interface WeappComponentInstance extends ComponentPublicInstance {
  __weappSync: (nextMethods: ComponentOptions['methods']) => void
  __weappInvokePageLifetime: (...invocation: PageLifetimeInvocation) => void
  selectOwnerComponent: () => WeappComponentInstance | undefined
}

export interface CreateComponentElementClassOptions {
  BaseElement: typeof HTMLElement
  runtimeState: ComponentRuntimeState
  instances: Set<WeappComponentInstance>
}
