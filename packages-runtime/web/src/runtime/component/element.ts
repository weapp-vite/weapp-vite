import type {
  CreateComponentElementClassOptions,
  WeappComponentInstance,
} from './elementTypes'
import type {
  ComponentOptions,
  ComponentPublicInstance,
  DataRecord,
  PageLifetimeInvocation,
  TriggerEventOptions,
} from './types'
import type { ClassAttributeElement } from './virtualHost'
import { WEVU_HOST_COMMIT_PROMISE_KEY, WEVU_HOST_INSTALL_METHOD_KEY } from '@weapp-core/constants'
import { html } from 'lit'
import { getAppStyle, trackAppStyle } from '../appStyle'
import { markComponentEvent, registerComponentEventTarget } from '../componentEvents'
import { recordControlledDataCommit, releaseLegacyControlledValues } from '../controlledAttributes'
import { commitLegacyDatasetBindings, releaseLegacyDatasetBindings, resetLegacyDatasetRender } from '../legacyTemplate/dataset'
import { legacyMarkup } from '../legacyTemplate/markup'
import { createIntersectionObserverBridge } from '../polyfill/intersectionObserver'
import { createRenderContext } from '../renderContext'
import { hasOwn } from '../utils/object'
import { supportsLit } from './constants'
import {
  createScopedSelectorQuery,
  resolveRenderRoot,
  selectRuntimeComponent,
  selectRuntimeComponents,
} from './dom'
import { bindRuntimeEvents, releaseRuntimeEvents } from './events'
import { runComponentObservers } from './observers'
import { createComponentPublicInstance } from './publicInstance'
import { resolveRelationNodes } from './relations'
import { createWebSlotsProxy } from './slots'
import { assignDataPath, cloneCommittedValue, cloneValue, coerceValue, parseDataPath, resolveDataPath, toCamelCase } from './utils'
import {
  clearVirtualHostClasses,
  clearVirtualHostParts,
  syncVirtualHostClasses,
  syncVirtualHostParts,
} from './virtualHost'

export type { WeappComponentInstance } from './elementTypes'
export type WeappComponentElementClass = typeof HTMLElement & {
  new (): WeappComponentInstance
}

function resolveComposedParent(node: Node): Node | undefined {
  const assignedSlot = (node as Element).assignedSlot
  if (assignedSlot) {
    return assignedSlot
  }
  if (node.parentNode) {
    return node.parentNode
  }
  const root = node.getRootNode?.()
  return root instanceof ShadowRoot ? root.host : undefined
}

function isWeappComponentInstance(value: unknown): value is WeappComponentInstance {
  return Boolean(
    value
    && typeof value === 'object'
    && typeof (value as WeappComponentInstance).__weappSync === 'function',
  )
}

export function createComponentElementClass({
  BaseElement,
  runtimeState,
  instances,
}: CreateComponentElementClassOptions): WeappComponentElementClass {
  const RuntimeBaseElement = BaseElement as typeof HTMLElement & {
    readonly observedAttributes?: string[]
  }
  class WeappWebComponent extends RuntimeBaseElement implements WeappComponentInstance {
    static get observedAttributes() {
      const inherited = super.observedAttributes ?? []
      return Array.from(new Set([...inherited, ...runtimeState.observedAttributes]))
    }

    #state: DataRecord
    #properties: DataRecord
    #methods: Record<string, (event: any) => any> = {}
    #setupMethods: Record<string, (...args: any[]) => any> = {}
    #publicInstance: ComponentPublicInstance
    #exposedMethodNames = new Set<string>()
    #isMounted = false
    #renderContext = createRenderContext(this, {})
    #usesLegacyTemplate = false
    #readyFired = false
    #observerInitDone = false
    #observedKeys = new Set<string>()
    #virtualHostClassTokens = new Set<string>()
    #virtualHostPartTokens = new Set<string>()
    #virtualHostRootElement: ClassAttributeElement | undefined
    #needsSetDataRecovery = false
    #hostCommitPromise: Promise<void> | undefined
    #hostCommitUpdate: Promise<boolean> | undefined
    readonly data!: DataRecord
    readonly properties!: DataRecord

    constructor() {
      super()
      registerComponentEventTarget(this)
      const dataOption = runtimeState.componentRef.data ?? {}
      this.#properties = { ...runtimeState.defaultPropertyValues }
      this.#state = { ...cloneValue(this.#properties), ...cloneValue(dataOption) }
      Object.defineProperty(this.#state, '$slots', {
        configurable: true,
        enumerable: true,
        value: createWebSlotsProxy(() => this.#state.vueSlots),
      })
      Object.defineProperties(this, {
        data: {
          configurable: true,
          enumerable: true,
          get: () => this.#state,
        },
        properties: {
          configurable: true,
          enumerable: true,
          get: () => this.#properties,
        },
      })
      this.#publicInstance = createComponentPublicInstance(
        this,
        WeappWebComponent.prototype,
        key => typeof key === 'string' ? this.#methods[key] : undefined,
        this.#properties,
      )
      for (const [propName] of runtimeState.propertyEntries) {
        Object.defineProperty(this, propName, {
          configurable: true,
          enumerable: true,
          get: () => this.#state[propName],
          set: value => this.#setProperty(propName, value),
        })
      }
      this.#syncMethods(runtimeState.componentRef.methods ?? {})
      if (!supportsLit) {
        const host = this as unknown as HTMLElement
        if (!host.shadowRoot && typeof host.attachShadow === 'function') {
          host.attachShadow({ mode: 'open' })
        }
        ;(this as any).renderRoot = host.shadowRoot ?? host
      }
      instances.add(this)
      runtimeState.lifetimes.created?.call(this.#publicInstance)
    }

    get [WEVU_HOST_COMMIT_PROMISE_KEY]() {
      // 回调异常属于当前提交；后续属性更新或 HMR 必须等待自己的 Lit 提交。
      if (!supportsLit) {
        return undefined
      }
      // 动态 Lit 基类不会在静态声明中暴露 updateComplete。
      const litElement = this as unknown as { updateComplete: Promise<boolean> }
      const update = litElement.updateComplete
      return this.#hostCommitUpdate === update ? this.#hostCommitPromise : update
    }

    setData(patch: DataRecord, callback?: () => void) {
      const changed = this.#applyDataPatch(patch)
      if (supportsLit && (changed || this.#needsSetDataRecovery)) {
        if (!changed) {
          this.requestUpdate()
        }
        // 动态 Lit 基类不会在静态声明中暴露 updateComplete。
        const litElement = this as unknown as { updateComplete: Promise<boolean> }
        const update = litElement.updateComplete
        const commitPromise = update.then(
          () => {
            this.#needsSetDataRecovery = false
            callback?.()
          },
          (cause) => {
            this.#needsSetDataRecovery = true
            throw cause
          },
        )
        this.#hostCommitPromise = commitPromise
        this.#hostCommitUpdate = update
        return commitPromise
      }
      callback?.()
    }

    triggerEvent(name: string, detail?: any, options: TriggerEventOptions = {}) {
      this.dispatchEvent(markComponentEvent(new CustomEvent(name, {
        detail,
        bubbles: options.bubbles ?? false,
        composed: options.composed ?? false,
      })))
    }

    [WEVU_HOST_INSTALL_METHOD_KEY](methods: Readonly<Record<string, (...args: any[]) => any>>) {
      const bound: Record<string, (...args: any[]) => any> = {}
      for (const [name, method] of Object.entries(methods)) {
        bound[name] = method.bind(this.#publicInstance)
      }
      this.#setupMethods = bound
      this.#syncMethods(runtimeState.componentRef.methods)
      this.requestUpdate()
    }

    createSelectorQuery() {
      return createScopedSelectorQuery(this)
    }

    createIntersectionObserver(options?: {
      initialRatio?: number
      observeAll?: boolean
      thresholds?: number[]
    }) {
      return createIntersectionObserverBridge(this, options)
    }

    selectComponent(selector: string) {
      return selectRuntimeComponent(this, selector)
    }

    selectAllComponents(selector: string) {
      return selectRuntimeComponents(this, selector)
    }

    getRelationNodes(relationPath: string) {
      const relation = runtimeState.componentRef.relations?.[relationPath]
      return relation
        ? resolveRelationNodes(this, runtimeState.id, relationPath, relation.type)
        : []
    }

    selectOwnerComponent() {
      let current = resolveComposedParent(this)
      while (current) {
        if (isWeappComponentInstance(current)) {
          return current
        }
        current = resolveComposedParent(current)
      }
      return undefined
    }

    connectedCallback() {
      instances.add(this)
      const superConnected = (BaseElement.prototype as { connectedCallback?: () => void }).connectedCallback
      if (supportsLit && typeof superConnected === 'function') {
        superConnected.call(this)
      }
      this.#applyAttributes()
      if (runtimeState.observerInitEnabled) {
        this.#runInitialObservers()
      }
      runtimeState.lifetimes.attached?.call(this.#publicInstance)
      this.#isMounted = true
      commitLegacyDatasetBindings(resolveRenderRoot(this), this.#renderContext)
      trackAppStyle(this, runtimeState.inheritAppStyle)
      this.requestUpdate()
    }

    disconnectedCallback() {
      const superDisconnected = (BaseElement.prototype as { disconnectedCallback?: () => void }).disconnectedCallback
      if (supportsLit && typeof superDisconnected === 'function') {
        superDisconnected.call(this)
      }
      this.#isMounted = false
      releaseRuntimeEvents(resolveRenderRoot(this))
      releaseLegacyControlledValues(this.#renderContext)
      releaseLegacyDatasetBindings(this.#renderContext)
      trackAppStyle(this, false)
      instances.delete(this)
      runtimeState.lifetimes.detached?.call(this.#publicInstance)
    }

    attributeChangedCallback(attrName: string, oldValue: string | null, newValue: string | null) {
      const superAttributeChanged = (BaseElement.prototype as {
        attributeChangedCallback?: (name: string, oldValue: string | null, newValue: string | null) => void
      }).attributeChangedCallback
      if (supportsLit && typeof superAttributeChanged === 'function') {
        superAttributeChanged.call(this, attrName, oldValue, newValue)
      }
      const propName = toCamelCase(attrName)
      if (!hasOwn(this.#properties, propName)) {
        return
      }
      const propOption = runtimeState.componentRef.properties?.[propName]
      this.#setProperty(propName, coerceValue(newValue, propOption?.type))
    }

    firstUpdated() {
      runtimeState.lifetimes.ready?.call(this.#publicInstance)
      this.#readyFired = true
    }

    updated() {
      this.#syncVirtualHostClasses()
      if (this.#usesLegacyTemplate) {
        bindRuntimeEvents(resolveRenderRoot(this), this.#methods, this)
      }
      else {
        releaseRuntimeEvents(resolveRenderRoot(this))
      }
      commitLegacyDatasetBindings(resolveRenderRoot(this), this.#renderContext)
    }

    render() {
      resetLegacyDatasetRender(this.#renderContext)
      const result = runtimeState.templateRef(this.#state, this.#renderContext)
      const appStyle = runtimeState.inheritAppStyle ? getAppStyle() : ''
      this.#usesLegacyTemplate = typeof result === 'string'
      return html`<style>${appStyle}</style><style>${runtimeState.styleRef}</style>${typeof result === 'string' ? legacyMarkup(result, this.#renderContext) : result}`
    }

    requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: unknown) {
      const superRequestUpdate = (BaseElement.prototype as any).requestUpdate
      if (supportsLit && typeof superRequestUpdate === 'function') {
        return superRequestUpdate.call(this, name, oldValue, options)
      }
      if (this.#isMounted) {
        this.#renderLegacy()
      }
      return undefined
    }

    #applyAttributes() {
      if (!this.attributes || typeof this.attributes[Symbol.iterator] !== 'function') {
        return
      }
      for (const attr of this.attributes) {
        this.attributeChangedCallback(attr.name, null, attr.value)
      }
    }

    #applyDataPatch(patch: DataRecord) {
      if (!patch || typeof patch !== 'object') {
        return false
      }
      let changed = false
      const changedKeys: string[] = []
      const previousProperties: DataRecord = {}
      const submittedPaths: string[][] = []
      let copiedContainers: WeakSet<object> | undefined
      for (const [path, value] of Object.entries(patch)) {
        const segments = parseDataPath(path)
        const topKey = segments[0]
        if (!topKey || topKey === '$slots') {
          continue
        }
        submittedPaths.push(segments)
        let nextValue = value
        if (value !== null && typeof value === 'object') {
          // 整体提交需刷新整个子树，新的外层对象也可能复用已原地修改的后代。
          // 快照可保留内部别名，路径更新仍需按分支取得写入所有权。
          nextValue = cloneCommittedValue(value)
        }
        else if (Object.is(resolveDataPath(this.#state, segments), value)) {
          continue
        }
        if (hasOwn(this.#properties, topKey) && !hasOwn(previousProperties, topKey)) {
          previousProperties[topKey] = this.#properties[topKey]
        }
        if (segments.length > 1) {
          copiedContainers ??= new WeakSet<object>()
        }
        assignDataPath(this.#state, segments, nextValue, copiedContainers)
        if (hasOwn(this.#properties, topKey)) {
          this.#properties[topKey] = this.#state[topKey]
        }
        changedKeys.push(path)
        changed = true
      }
      const controlled = recordControlledDataCommit(this.#renderContext, submittedPaths)
      if (changed || controlled) {
        this.requestUpdate()
      }
      if (changed) {
        runComponentObservers(runtimeState.componentRef, this.#publicInstance, changedKeys, previousProperties)
        for (const key of changedKeys) {
          if (runtimeState.componentRef.properties?.[key]?.observer) {
            this.#observedKeys.add(key)
          }
        }
      }
      return changed || controlled
    }

    #setProperty(name: string, value: any) {
      const propOption = runtimeState.componentRef.properties?.[name]
      const coerced = coerceValue(value, propOption?.type)
      const oldValue = this.#properties[name]
      if (oldValue === coerced) {
        return
      }
      this.#properties[name] = coerced
      this.#state[name] = coerced
      if (this.#isMounted) {
        this.requestUpdate()
      }
      runComponentObservers(runtimeState.componentRef, this.#publicInstance, [name], { [name]: oldValue })
      if (propOption?.observer) {
        this.#observedKeys.add(name)
      }
    }

    #runInitialObservers() {
      if (this.#observerInitDone) {
        return
      }
      this.#observerInitDone = true
      for (const [propName, propOption] of runtimeState.propertyEntries) {
        if (!propOption.observer || this.#observedKeys.has(propName)) {
          continue
        }
        const value = this.#state[propName]
        propOption.observer.call(this.#publicInstance, value, undefined)
        this.#observedKeys.add(propName)
      }
    }

    #syncMethods(nextMethods: ComponentOptions['methods']) {
      const resolved = nextMethods ?? {}
      const bound: Record<string, (event: any) => any> = {}
      for (const [name, fn] of Object.entries(resolved)) {
        if (typeof fn === 'function') {
          bound[name] = fn.bind(this.#publicInstance)
        }
      }
      Object.assign(bound, this.#setupMethods)
      for (const name of this.#exposedMethodNames) {
        if (name in bound) {
          continue
        }
        const descriptor = Object.getOwnPropertyDescriptor(this, name)
        if (descriptor?.configurable && descriptor.value === this.#methods[name]) {
          delete (this as unknown as Record<string, unknown>)[name]
        }
        this.#exposedMethodNames.delete(name)
      }
      for (const key of Object.keys(this.#methods)) {
        if (!(key in bound)) {
          delete this.#methods[key]
        }
      }
      for (const [key, fn] of Object.entries(bound)) {
        const previous = this.#methods[key]
        this.#methods[key] = fn
        if (this.#exposedMethodNames.has(key)) {
          const descriptor = Object.getOwnPropertyDescriptor(this, key)
          if (!descriptor?.configurable || descriptor.value !== previous) {
            continue
          }
        }
        else if (key in this) {
          continue
        }
        Object.defineProperty(this, key, {
          configurable: true,
          enumerable: false,
          writable: true,
          value: fn,
        })
        this.#exposedMethodNames.add(key)
      }
      releaseLegacyDatasetBindings(this.#renderContext)
      this.#renderContext = createRenderContext(this, this.#methods)
    }

    __weappSync(nextMethods: ComponentOptions['methods']) {
      this.#syncMethods(nextMethods)
      trackAppStyle(this, this.#isMounted && runtimeState.inheritAppStyle)
      this.requestUpdate()
    }

    __weappInvokePageLifetime(...[type, event]: PageLifetimeInvocation) {
      if (type === 'resize') {
        runtimeState.pageLifetimes.resize?.call(this.#publicInstance, event)
      }
      else {
        runtimeState.pageLifetimes[type]?.call(this.#publicInstance)
      }
    }

    #renderLegacy() {
      resetLegacyDatasetRender(this.#renderContext)
      const result = runtimeState.templateRef(this.#state, this.#renderContext)
      const root = resolveRenderRoot(this)
      const appStyle = runtimeState.inheritAppStyle ? getAppStyle() : ''
      const styleMarkup = `<style>${appStyle}</style><style>${runtimeState.styleRef}</style>`
      if (typeof result === 'string') {
        root.innerHTML = `${styleMarkup}${result}`
        bindRuntimeEvents(root as ShadowRoot, this.#methods, this)
      }
      else if (result == null) {
        root.innerHTML = styleMarkup
      }
      else {
        root.innerHTML = `${styleMarkup}${String(result)}`
      }
      commitLegacyDatasetBindings(root, this.#renderContext)
      this.#syncVirtualHostClasses()
      if (!this.#readyFired) {
        runtimeState.lifetimes.ready?.call(this.#publicInstance)
        this.#readyFired = true
      }
    }

    #syncVirtualHostClasses() {
      const host = this as unknown as ClassAttributeElement
      if (!runtimeState.componentRef.options?.virtualHost) {
        clearVirtualHostClasses(host, this.#virtualHostClassTokens)
        clearVirtualHostParts(this.#virtualHostRootElement, this.#virtualHostPartTokens)
        this.#virtualHostRootElement = undefined
        return
      }
      const root = resolveRenderRoot(this)
      syncVirtualHostClasses(host, root, this.#virtualHostClassTokens)
      this.#virtualHostRootElement = syncVirtualHostParts(
        root,
        this.#virtualHostRootElement,
        this.#virtualHostPartTokens,
      )
    }
  }

  return WeappWebComponent as WeappComponentElementClass
}
