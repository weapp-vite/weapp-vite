import type {
  HeadlessSession,
  HeadlessTestingPageHandle,
  HeadlessTestingSessionHandle,
  HeadlessWxActionSheetMockDefinition,
  HeadlessWxDownloadFileMockDefinition,
  HeadlessWxModalMockDefinition,
  HeadlessWxRequestMockDefinition,
  HeadlessWxUploadFileMockDefinition,
  PlatformAdapter,
  RuntimeDiagnosticEntry,
} from '@mpcore/simulator'
import type { MiniProgramLocatorQueries } from './locator'
import type { MiniProgramNode, MiniProgramScreen } from './screen'
import type { MiniProgramUser } from './user'

export interface MiniProgramArtifact {
  appConfigPath?: string
  miniprogramRootPath?: string
  projectPath: string
}

export interface WxHostMock {
  actionSheet?: HeadlessWxActionSheetMockDefinition | HeadlessWxActionSheetMockDefinition[]
  downloadFile?: HeadlessWxDownloadFileMockDefinition | HeadlessWxDownloadFileMockDefinition[]
  modal?: HeadlessWxModalMockDefinition | HeadlessWxModalMockDefinition[]
  request?: HeadlessWxRequestMockDefinition | HeadlessWxRequestMockDefinition[]
  uploadFile?: HeadlessWxUploadFileMockDefinition | HeadlessWxUploadFileMockDefinition[]
}

export interface CreateTestProjectOptions {
  artifact: MiniProgramArtifact
  /**
   * 在首次导航和页面 onLoad 之前配置会话，可预先写入登录态、storage 或调用宿主 API。
   * 每次 renderPage / renderComponent 创建的新会话都会执行。
   */
  configureSession?: (session: HeadlessSession) => void | Promise<void>
  failOnConsoleError?: boolean
  host?: WxHostMock
  /** 在会话创建后、配置与首次导航之前执行，可提前订阅 console 日志。 */
  onSessionCreated?: (session: HeadlessTestingSessionHandle) => void | Promise<void>
  platform?: PlatformAdapter
}

export interface RenderComponentOptions {
  /** 从首次挂载开始收集指定事件，无需提供回调。 */
  events?: string[]
  on?: Record<string, MiniProgramEventListener>
  properties?: Record<string, unknown>
  slots?: Record<string, string>
  /** 递归替换本次渲染的组件别名；字符串路径相对于小程序产物根目录。 */
  usingComponents?: Record<string, string | InlineComponentStub>
}

export type MiniProgramEventListener = (detail: unknown, event: Record<string, any>) => void

/** 声明式子组件替身；properties 的值为默认属性值。 */
export interface InlineComponentStub {
  data?: Record<string, unknown>
  properties?: Record<string, unknown>
  template?: string
}

export interface MiniProgramEmittedEvents {
  (eventName: string): unknown[]
  (): Record<string, unknown[]>
}

export interface MiniProgramComponentPropsReader {
  (name: string): unknown
  (): Record<string, unknown>
}

export interface MiniProgramRenderResult extends MiniProgramLocatorQueries {
  close: () => Promise<void>
  diagnostics: () => RuntimeDiagnosticEntry[]
  emitted: MiniProgramEmittedEvents
  page: HeadlessTestingPageHandle
  screen: MiniProgramScreen
  user: MiniProgramUser
}

export interface MiniProgramEmissionSource {
  emitted: (eventName: string) => unknown[]
}

export interface MiniProgramComponentRenderResult extends MiniProgramRenderResult {
  /** 移除当前事件的全部订阅，或移除指定回调的全部订阅。 */
  off: (eventName: string, listener?: MiniProgramEventListener) => void
  /** 每次调用建立独立订阅；返回值仅取消本次订阅，省略回调时只收集事件。 */
  on: (eventName: string, listener?: MiniProgramEventListener) => () => void
  /** 测试侧属性快照（初始 properties 与 setProps() 的合并视图，不含组件在 Component() 中声明的默认值）；传入名称时读取单个属性，与 setProps() 对称。 */
  props: MiniProgramComponentPropsReader
  /** 更新当前组件实例的数据，并等待渲染完成。 */
  setData: (data: Record<string, unknown>) => Promise<void>
  /** 通过宿主绑定更新当前组件的属性，并等待渲染完成。 */
  setProps: (properties: Record<string, unknown>) => Promise<void>
  /** @deprecated 请改用 `setProps(properties)`，两者完全一致。 */
  setProperties: (properties: Record<string, unknown>) => Promise<void>
  /** 移除组件主体并触发真实卸载流程，保留可独立关闭的测试会话。 */
  unmount: () => Promise<void>
}

export interface MiniProgramMatcherResult {
  message: () => string
  pass: boolean
}

export type MiniProgramNodeLike = MiniProgramNode
