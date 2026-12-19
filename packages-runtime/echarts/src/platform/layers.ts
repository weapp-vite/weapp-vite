import type { EChartsOption, EChartsType } from 'echarts'

// 同步切页时，旧循环可能还有一帧在队列中。与 ZRender 使用同一帧源，等旧回调退出再恢复。
function afterQueuedFrame(run: () => void) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && typeof window.cancelAnimationFrame === 'function') {
    const id = window.requestAnimationFrame(run)
    return () => window.cancelAnimationFrame(id)
  }
  const id = setTimeout(run, 16)
  return () => clearTimeout(id)
}

function invalidateRedraw(painter: object | undefined) {
  if (!painter || typeof Reflect.get(painter, '_redrawId') !== 'number') {
    return false
  }
  return Reflect.set(painter, '_redrawId', null)
}

/** 仅管理当前实例的帧循环，不改原型或全局调度器。 */
export function guardChartAnimation(chart: EChartsType, report: (error: unknown) => void) {
  const zr = chart.getZr()
  const { animation, painter } = zr
  const update = animation?.update
  const start = animation?.start
  let failed = false
  let suspended = false
  let pausedByGuard = false
  let restart: (() => void) | undefined
  let cancelResume: (() => void) | undefined
  let frameInterval = 0
  let lastFrame = -Infinity

  function deferStart() {
    restart ??= start
  }

  function suspend() {
    cancelResume?.()
    cancelResume = undefined
    if (!animation || suspended || failed || chart.isDisposed()) {
      return
    }
    suspended = true
    const running: unknown = Reflect.get(animation, '_running')
    const paused: unknown = Reflect.get(animation, '_paused')
    // 只恢复自己发起的暂停，无法判断暂停归属时保留引擎状态。
    pausedByGuard = paused === false && typeof animation.pause === 'function' && typeof animation.resume === 'function'
    if (pausedByGuard) {
      animation.pause()
    }
    if (typeof start !== 'function') {
      return
    }
    animation.start = deferStart
    // ZRender 6.1 的 pause 仍会预约帧，start 又会重置累计暂停时间。
    // 仅在能识别并续接原循环时停止它，否则保留引擎调度，由 update 挡住后台帧。
    const startLoop = Reflect.get(animation, '_startLoop')
    if (typeof running === 'boolean' && typeof paused === 'boolean'
      && typeof animation.stop === 'function' && typeof startLoop === 'function') {
      if (running) {
        restart = pausedByGuard || paused ? startLoop : start
      }
      animation.stop()
    }
    // 渐进层的续帧绕过 Animation，只有能取消旧批次时才请求重绘。
    if (running === true && painter && Reflect.get(painter, '_needsManuallyCompositing')
      && typeof zr.refresh === 'function' && invalidateRedraw(painter)) {
      zr.refresh()
    }
  }

  function resume() {
    if (!suspended || cancelResume || failed) {
      return
    }
    cancelResume = afterQueuedFrame(() => {
      cancelResume = undefined
      suspended = false
      if (animation.start === deferStart) {
        animation.start = start
      }
      if (chart.isDisposed()) {
        return
      }
      if (pausedByGuard) {
        animation.resume()
      }
      lastFrame = -Infinity
      const run = restart
      restart = undefined
      run?.call(animation)
    })
  }

  /** 限制当前实例的动画更新间隔（毫秒），传入 0 恢复原帧率。 */
  function setFrameInterval(ms: number) {
    const interval = Number.isFinite(ms) && ms > 0 ? ms : 0
    if (frameInterval !== interval) {
      frameInterval = interval
      lastFrame = -Infinity
    }
  }

  function guardedUpdate(skipFrame?: boolean) {
    if (suspended) {
      return
    }
    if (failed) {
      // refresh / wakeUp 可能重新启动已停止的动画。
      animation.stop?.()
      return
    }
    // flush 和 refreshImmediately 用 update(true) 同步推进动画，不消耗异步帧的额度。
    if (frameInterval && !skipFrame) {
      const now = Date.now()
      if (now >= lastFrame && now - lastFrame < frameInterval) {
        return
      }
      // 保留小于一帧的余量。否则 16ms 时钟按 33.3ms 限帧会固定等到 48ms。
      const gap = now - lastFrame
      lastFrame = gap >= frameInterval && gap < frameInterval * 2 ? lastFrame + frameInterval : now
    }
    try {
      update.call(animation, skipFrame)
    }
    catch (error) {
      failed = true
      animation.stop?.()
      report(error)
    }
  }
  if (typeof update === 'function') {
    animation.update = guardedUpdate
  }
  return {
    suspend,
    resume,
    setFrameInterval: typeof update === 'function' ? setFrameInterval : undefined,
    dispose() {
      cancelResume?.()
      cancelResume = undefined
      suspended = false
      restart = undefined
      if (animation?.start === deferStart) {
        animation.start = start
      }
      if (animation?.update === guardedUpdate) {
        animation.update = update
      }
      invalidateRedraw(painter)
    },
  }
}

interface CanvasLayer {
  virtual?: boolean
  motionBlur?: boolean
  dom?: { width: number, height: number }
  domBack?: { width: number, height: number }
}

/** 仅在紧邻 dispose 前调用：结束本实例的离屏合成，缩小离屏层和拖尾缓存，不调整主画布尺寸。 */
export function releaseCanvasLayers(chart: EChartsType) {
  const painter = chart.getZr().painter
  if (painter && 'eachBuiltinLayer' in painter && typeof painter.eachBuiltinLayer === 'function') {
    // ZRender 6.1 单画布恢复直绘后，空飞线在 dispose 中调用 getLayer().clear(true)
    // 会复用即将清空的主画布，不会为从未绘制的 zlevel 新建整帧画布和拖尾缓存。
    if (Reflect.get(painter, '_needsManuallyCompositing') === true) {
      Reflect.set(painter, '_needsManuallyCompositing', false)
    }
    painter.eachBuiltinLayer((layer: CanvasLayer) => {
      // dispose 会再次 clear；禁止它再分配拖尾缓存或从已缩小的画布复制上一帧。
      if (layer.motionBlur) {
        layer.motionBlur = false
      }
      if (layer.virtual && layer.dom) {
        layer.dom.width = 1
        layer.dom.height = 1
      }
      if (layer.domBack) {
        layer.domBack.width = 1
        layer.domBack.height = 1
      }
    })
  }
}

interface Layer {
  id?: string
  name?: string
  zlevel: number
  z: number
  type?: string
  count?: number
  large?: boolean
  coordinateSystem?: string
  progressive?: number | false
  progressiveThreshold?: number
  effect?: boolean
  trailLength?: number
  datasetIndex?: number
  datasetId?: string
}

interface LayerState {
  groups: Map<string, Layer[]>
  buffers: Set<string>
  progressive?: number | false
  progressiveThreshold?: number
}

// 只投影影响分层的字段，不把 option、数据、绘制回调或响应式对象带入下一次更新。
interface LayerInput extends Partial<Omit<Layer, 'id' | 'name' | 'effect' | 'datasetId'>> {
  id?: string | number
  name?: string | number
  data?: ArrayLike<unknown>
  source?: ArrayLike<unknown>
  datasetId?: string | number
  effect?: { show?: boolean, trailLength?: number }
  elements?: LayerInput[]
  children?: LayerInput[]
}

const componentZ: Record<string, number> = {
  grid: 0,
  xAxis: 0,
  yAxis: 0,
  polar: 0,
  radiusAxis: 0,
  angleAxis: 0,
  geo: 0,
  radar: 0,
  parallel: 0,
  parallelAxis: 0,
  singleAxis: 0,
  matrix: -50,
  calendar: 2,
  graphic: 0,
  legend: 4,
  visualMap: 4,
  dataZoom: 4,
  timeline: 4,
  title: 6,
  toolbox: 6,
  thumbnail: 10,
  axisPointer: 50,
  tooltip: 60,
  brush: 10000,
}

function collectGraphics(items: LayerInput[], result: LayerInput[]) {
  for (const item of items) {
    result.push(item)
    const children = item?.elements ?? item?.children
    if (children) {
      collectGraphics(children, result)
    }
  }
  return result
}

function mergeGroup(state: LayerState, group: string, input: LayerInput | LayerInput[]) {
  const layers = state.groups.get(group) ?? []
  const existing = layers.length
  const list = Array.isArray(input) ? input : [input]
  const items = group === 'graphic' ? collectGraphics(list, []) : list
  // 与 ECharts 普通合并一致：先保留 id 命中位置，再按名称和剩余下标匹配。
  const matched = new Set<number>()
  const indices: number[] = []
  if (existing) {
    const ids = new Map<string, number>()
    layers.forEach((layer, index) => {
      if (layer.id != null) {
        ids.set(layer.id, index)
      }
    })
    items.forEach((item, i) => {
      const index = item?.id == null ? undefined : ids.get(String(item.id))
      if (index != null) {
        indices[i] = index
        matched.add(index)
      }
    })
    items.forEach((item, i) => {
      if (item?.id == null && item?.name != null) {
        const index = layers.findIndex((layer, j) => !matched.has(j) && layer.name === String(item.name))
        if (index >= 0) {
          matched.add(index)
          indices[i] = index
        }
      }
    })
  }
  let next = 0
  items.forEach((item, i) => {
    if (!item) {
      return
    }
    let index = indices[i]
    if (index == null && item.id == null) {
      while (matched.has(next)) {
        next++
      }
      index = next++
    }
    const previous = index < existing ? layers[index] : undefined
    // ECharts 切换系列类型会新建模型，仅沿用匹配身份；旧画布仍由 buffers 计费。
    const replace = group === 'series' && item.type != null && item.type !== previous?.type
    const layer: Layer = previous && !replace
      ? previous
      : { id: previous?.id, name: previous?.name, zlevel: 0, z: componentZ[group] ?? 0 }
    if (item.id != null) {
      layer.id = String(item.id)
    }
    if (item.name != null) {
      layer.name = String(item.name)
    }
    layer.zlevel = item.zlevel ?? layer.zlevel
    if (group === 'series') {
      layer.type = item.type ?? layer.type
      layer.count = item.data?.length ?? layer.count
      layer.coordinateSystem = item.coordinateSystem ?? layer.coordinateSystem
      layer.large = item.large ?? layer.large
      layer.progressive = item.progressive ?? layer.progressive
      layer.progressiveThreshold = item.progressiveThreshold ?? layer.progressiveThreshold
      layer.effect = item.effect?.show ?? layer.effect
      layer.trailLength = item.effect?.trailLength ?? layer.trailLength
      layer.datasetIndex = item.datasetIndex ?? layer.datasetIndex
      layer.datasetId = item.datasetId == null ? layer.datasetId : String(item.datasetId)
      if (layer !== previous) {
        // treemap 未指定 z，分层时按 0 排在默认飞线之前。
        layer.z = layer.type === 'treemap' ? 0 : layer.type === 'line' ? 3 : 2
      }
    }
    else if (group === 'dataset') {
      layer.count = item.source?.length ?? layer.count ?? Infinity
    }
    layer.z = item.z ?? layer.z
    if (!previous) {
      layers.push(layer)
    }
    else if (replace) {
      layers[index] = layer
    }
  })
  state.groups.set(group, layers)
}

type UnitOption = NonNullable<EChartsOption['media']>[number]['option']

function applyOption(state: LayerState, option: UnitOption) {
  if (typeof option.progressiveThreshold === 'number') {
    state.progressiveThreshold = option.progressiveThreshold
  }
  if (typeof option.progressive === 'number' || option.progressive === false) {
    state.progressive = option.progressive
  }
  for (const group in option) {
    if (group !== 'series' && group !== 'dataset' && typeof componentZ[group] !== 'number') {
      continue
    }
    const input = option[group] as LayerInput | LayerInput[] | undefined
    if (input) {
      mergeGroup(state, group, input)
    }
  }
}

function countBuffers(state: LayerState, append = false) {
  // 普通坐标系和默认组件共用底层。组件先于同 z 的系列参与 ECharts 的稳定排序。
  const ordered: Layer[] = [{ zlevel: 0, z: 0 }]
  for (const [group, layers] of state.groups) {
    if (group !== 'series' && group !== 'dataset') {
      ordered.push(...layers)
    }
  }
  const series = state.groups.get('series')
  if (series) {
    ordered.push(...series)
  }
  ordered.sort((a, b) => a.zlevel - b.zlevel || a.z - b.z)
  const datasets = state.groups.get('dataset')
  let previousLevel = -Infinity
  let previousKey: Layer | number = 0
  let aboveIncremental = false
  for (const layer of ordered) {
    const { type, large, effect } = layer
    const lines = type === 'lines'
    const keyed = lines || type === 'scatter'
    const defaultThreshold = keyed && large
      ? (lines ? 20000 : 10000)
      : type === 'candlestick' ? 10000 : state.progressiveThreshold ?? 3000
    const threshold = layer.progressiveThreshold ?? defaultThreshold
    const count = layer.count ?? (layer.datasetId == null
      ? datasets?.[layer.datasetIndex ?? 0]
      : datasets?.find(dataset => dataset.id === layer.datasetId))?.count ?? 0
    const trail = lines && effect ? Math.max(0, layer.trailLength ?? 0.2) : 0
    // getZLevelKey 严格大于阈值时独占层；达到阈值就能渐进绘制，两者不等价。
    const key = keyed && count > threshold ? layer : trail
    const ownDefault = (keyed && large) || type === 'bar' || type === 'parallel' || type === 'candlestick'
    const progressive = layer.progressive ?? (ownDefault ? true : state.progressive ?? true)
    const incremental = progressive && count >= threshold && (type === 'scatter' || (lines && !effect)
      || (type === 'bar' && large) || (type === 'heatmap' && layer.coordinateSystem !== 'geo')
      || type === 'custom' || type === 'parallel' || type === 'candlestick')
    // appendData 只重绘系列，不重新执行 allocateZlevels。
    if (!append) {
      layer.zlevel = Math.max(previousLevel, layer.zlevel)
      if (layer.zlevel === previousLevel && key !== previousKey) {
        layer.zlevel++
      }
    }
    if (layer.zlevel !== previousLevel) {
      aboveIncremental = false
    }
    previousLevel = layer.zlevel
    previousKey = key
    // ZRender 每个 zlevel 最多有普通下层、渐进层、普通上层；拖尾另有上一帧缓冲。
    state.buffers.add(`${layer.zlevel}:${incremental ? 'incremental' : aboveIncremental ? 'above' : 'below'}`)
    if (incremental) {
      aboveIncremental = true
    }
    if (trail) {
      state.buffers.add(`${layer.zlevel}:back`)
    }
  }
  // 单层直接画在主画布；分层后主画布仍需保留以合成各离屏层。
  return state.buffers.size === 1 ? 1 : 1 + state.buffers.size
}

function snapshot(previous?: LayerState, buffers = new Set(previous?.buffers)): LayerState {
  const groups = new Map<string, Layer[]>()
  previous?.groups.forEach((layers, key) => groups.set(key, layers.map(layer => ({ ...layer }))))
  return { ...previous, groups, buffers }
}

function estimateOption(state: LayerState, option?: EChartsOption) {
  if (option) {
    applyOption(state, option.baseOption ?? option)
  }
  let count = countBuffers(state)
  // 时间轴和媒体规则的切换不经过组件 setOption，预留各帧可能用到的离屏层并去重。
  function include(override: UnitOption) {
    const frame = snapshot(state, state.buffers)
    applyOption(frame, override)
    count = countBuffers(frame)
  }
  option?.options?.forEach(include)
  option?.media?.forEach(rule => include(rule.option))
  return count
}

/** 预估不占用已提交的额度，只有实际更新成功才提交，失败的预估可直接丢弃。 */
export function createCanvasLayerPlan() {
  let current: LayerState | undefined
  let pending: LayerState | undefined
  return {
    estimate(option?: EChartsOption, replace = false): number {
      pending = snapshot(replace ? undefined : current)
      return estimateOption(pending, option)
    },
    estimateAppend({ seriesIndex, data }: Parameters<EChartsType['appendData']>[0], id?: string, window?: { count: number, replace: boolean }): number {
      pending = snapshot(current)
      const series = pending.groups.get('series')
      const layer = id == null || series?.[seriesIndex]?.id === id ? series?.[seriesIndex] : series?.find(item => item.id === id)
      if (layer) {
        layer.count = window?.count ?? (layer.count ?? 0) + (data.length ?? 0)
      }
      return countBuffers(pending, !window?.replace)
    },
    needsReset(): boolean {
      // 只有主画布时尚无离屏缓存。完整替换即使层数相同，也可能换了一批 zlevel。
      if (current && current.buffers.size > 1 && pending) {
        for (const buffer of current.buffers) {
          if (!pending.buffers.has(buffer)) {
            return true
          }
        }
      }
      return false
    },
    reset() {
      current = undefined
      pending = undefined
    },
    commit() {
      if (pending) {
        current = pending
        pending = undefined
      }
    },
  }
}

export function estimateCanvasLayers(option?: EChartsOption): number {
  return option ? estimateOption(snapshot(), option) : 1
}
