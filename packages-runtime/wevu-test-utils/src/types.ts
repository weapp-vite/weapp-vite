import type {
  ComponentPropsOptions,
  CreateAppOptions,
  DefineComponentOptions,
  InternalRuntimeState,
  MiniProgramAdapter,
  Ref,
  RuntimeInstance,
  SetDataSnapshotOptions,
  SetupContext,
  WevuPlugin,
} from 'wevu'
import type { WevuLifecycleHookName } from './lifecycle'

export type TestSetupContext = SetupContext<any, any, any, ComponentPropsOptions>

export type TestSetupFunction<Bindings extends Record<string, any> = Record<string, any>, Props extends Record<string, any> = Record<string, any>> = (
  props: Props,
  context: TestSetupContext,
) => Bindings | void

export type TestPlugin = WevuPlugin | readonly [WevuPlugin, ...any[]]

export interface TestGlobalMountOptions {
  plugins?: TestPlugin[]
  provide?: Map<any, unknown> | Record<PropertyKey, unknown>
  mocks?: Record<string, unknown>
  config?: {
    globalProperties?: Record<string, unknown>
  }
}

export interface MountOptions<
  Props extends Record<string, any> = Record<string, any>,
  Data extends Record<string, any> = Record<string, any>,
> {
  props?: Props
  data?: Data | (() => Data)
  computed?: CreateAppOptions['computed']
  methods?: CreateAppOptions['methods']
  watch?: CreateAppOptions['watch']
  setData?: SetDataSnapshotOptions
  global?: TestGlobalMountOptions
  route?: string
  componentName?: string
  adapter?: Pick<MiniProgramAdapter, 'setData'>
}

export interface ComponentMountOptions<Props extends Record<string, any> = Record<string, any>>
  extends Omit<MountOptions<Props>, 'props' | 'data' | 'computed' | 'methods' | 'watch' | 'setData'> {
  props?: Partial<Props>
  componentName?: string
}

export type WevuComponentInput<
  Props extends Record<string, any> = Record<string, any>,
> = DefineComponentOptions<ComponentPropsOptions, any, any, any, any>
  | (new () => { $props: Props } & Record<string, any>)
  | Record<string, any>

type ComponentInstance<Component> = Component extends abstract new (...args: any[]) => infer Instance
  ? Instance
  : Record<string, any>

export type ComponentPropsOf<Component> = ComponentInstance<Component> extends { $props: infer Props }
  ? Props extends Record<string, any> ? Props : Record<string, any>
  : Component extends { props: infer Props }
    ? Props extends ComponentPropsOptions ? import('wevu').InferProps<Props> : Record<string, any>
    : Record<string, any>

export type ComponentBindingsOf<Component> = ComponentInstance<Component> extends infer Instance
  ? Instance extends Record<string, any> ? Omit<Instance, '$props'> : Record<string, any>
  : Record<string, any>

export interface EmittedEventMap {
  [eventName: string]: unknown[][]
}

/** 将 setup 绑定类型中的 ref/computed 解包为其 value 类型。 */
export type UnwrappedBindings<Bindings extends Record<string, any>> = {
  [Key in keyof Bindings]: Bindings[Key] extends Ref<infer Value> ? Value : Bindings[Key]
}

export interface WevuTestWrapper<
  Bindings extends Record<string, any> = Record<string, any>,
  Props extends Record<string, any> = Record<string, any>,
  Data extends Record<string, any> = Record<string, any>,
> {
  readonly vm: Record<string, any> & Bindings & { $props: Props }
  /**
   * setup 返回值的解包视图：读取 ref/computed 直接得到 value，写入会回写 ref。
   * `vm` 保持原有未解包语义，两者并列存在。
   */
  readonly bindings: UnwrappedBindings<Bindings>
  readonly instance: RuntimeInstance<Data, any, any>
  readonly host: InternalRuntimeState
  readonly setDataCalls: readonly Record<string, any>[]
  readonly isUnmounted: boolean
  props: () => Props
  data: () => Data
  lastSetData: () => Record<string, any>
  setProps: (props: Partial<Props>) => Promise<void>
  setData: (data: Partial<Data> & Record<string, any>) => Promise<void>
  emitted: (() => EmittedEventMap) & ((eventName: string) => unknown[][] | undefined)
  /**
   * 触发 runtime 实际注册的小程序生命周期 hook。
   * 入参提示已知生命周期键，同时保留 `string` 兼容：旧代码可能从动态变量传入名称。
   * 未知名称仍在运行时抛错并列出可用值。
   */
  triggerHook: (name: WevuLifecycleHookName | (string & Record<never, never>), ...args: any[]) => Promise<void>
  nextTick: () => Promise<void>
  unmount: () => void
}
