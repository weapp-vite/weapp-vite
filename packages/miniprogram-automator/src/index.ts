/**
 * @file miniprogram-automator 对外导出入口。
 */
import Automator from './Automator'
import Connection from './Connection'
import Element, { ContextElement, CustomElement, InputElement, MovableViewElement, ScrollViewElement, SliderElement, SwiperElement, SwitchElement, TextareaElement } from './Element'
import Launcher from './Launcher'
import MiniProgram from './MiniProgram'
import Native from './Native'
import Page from './Page'
import { smartappAutomatorRuntime } from './SwanLauncher'
import Transport from './Transport'

export { Automator, Connection, ContextElement, CustomElement, Element, InputElement, Launcher, MiniProgram, MovableViewElement, Native, Page, ScrollViewElement, SliderElement, SwiperElement, SwitchElement, TextareaElement, Transport }
export const SmartappAutomator = smartappAutomatorRuntime
export type { AppServiceHeapUsage, AppServiceHeapUsageOptions } from './appServiceHeap'
export type { CDPCommandOptions, CDPEventListener, CDPSession } from './cdp'
export type { IEventOptions, ITouch, ITouchEventOptions } from './Element'
export * from './Launcher'
export { acquireAutomatorPortLease } from './launcher/portLease'
export type { AutomatorPortLease } from './launcher/portLease'
export * from './operation'
export * from './platform'
export type { ConsoleLogOptions, ConsoleLogSource, ConsoleRemoteObject, StructuredConsoleEntry } from './structuredConsole'

export * from './util'
