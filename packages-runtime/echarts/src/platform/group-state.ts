import type { ComponentModel, EChartsType, SeriesModel } from 'echarts'

type Model = SeriesModel['ecModel']
type ZoomQuery = Record<string, string | number | string[] | number[]>
type Selection = Record<string, boolean>
interface ZoomRange {
  start: number
  end: number
}
interface Zoom extends ComponentModel {
  eachTargetAxis: (visit: (dimension: string, index: number) => void) => void
  getAxisModel: (dimension: string, index: number) => ComponentModel
  getPercentRange: () => [number, number] | undefined
}
interface Legend extends ComponentModel {
  getData: () => { get: (key: 'name') => string }[]
  isSelected: (name: string) => boolean
}
interface MemberKeys {
  axes: Set<string>
  legends: Set<string>
}
interface GroupState {
  members: Set<MemberKeys>
  ranges: Map<string, ZoomRange>
  selected: Map<string, boolean>
}

const groups = new Map<string, GroupState>()
const refreshers = new WeakMap<EChartsType, () => void>()
const legendEvents = ['legendselectchanged', 'legendselected', 'legendunselected', 'legendselectall', 'legendinverseselect']

function eachAxis(zoom: Zoom, visit: (key: string) => void) {
  zoom.eachTargetAxis((dimension, index) => {
    const id = zoom.getAxisModel(dimension, index).option.id
    visit(`${dimension}:${id == null ? index : `#${id}`}`)
  })
}

function collectKeys(model: Model, keys: MemberKeys) {
  keys.axes.clear()
  keys.legends.clear()
  model.eachComponent('dataZoom', component => eachAxis(component as Zoom, key => keys.axes.add(key)))
  model.eachComponent('legend', (component) => {
    for (const item of (component as Legend).getData()) {
      keys.legends.add(item.get('name'))
    }
  })
}

/** 仅保留仍有成员使用的键；不按数量截断，避免丢失有效的联动状态。 */
function prune(state: GroupState, field: keyof MemberKeys, snapshots: Map<string, unknown>) {
  for (const key of snapshots.keys()) {
    let active = false
    for (const member of state.members) {
      if (member[field].has(key)) {
        active = true
        break
      }
    }
    if (!active) {
      snapshots.delete(key)
    }
  }
}

function pruneGroup(state: GroupState) {
  prune(state, 'axes', state.ranges)
  prune(state, 'legends', state.selected)
}

/** 静默更新不会触发 ECharts 的 updated 事件，需在 setOption 成功后同步成员的有效键。 */
export function refreshGroupState(chart: EChartsType): void {
  refreshers.get(chart)?.()
}

function captureZoom(model: Model, query: ZoomQuery, save: (key: string, range: ZoomRange) => void) {
  // 只读取本次动作命中的控件，使用换算后的百分比，兼容按值缩放和只更新一端的动作。
  model.eachComponent({ mainType: 'dataZoom', query }, (component) => {
    const zoom = component as Zoom
    const range = zoom.getPercentRange()
    if (range) {
      const [start, end] = range
      const snapshot = { start, end }
      eachAxis(zoom, key => save(key, snapshot))
    }
  })
}

function zoomScopes(model: Model) {
  // ECharts 会连带缩放所有共用坐标轴的控件。整个联动范围都匹配时才下发一次动作。
  const scopes = new Set<{ zoom: Zoom, axes: string[] }>()
  model.eachComponent('dataZoom', (component) => {
    const zoom = component as Zoom
    const axes: string[] = []
    eachAxis(zoom, key => axes.push(key))
    for (const scope of scopes) {
      if (scope.axes.some(key => axes.includes(key))) {
        axes.push(...scope.axes)
        scopes.delete(scope)
      }
    }
    if (axes.length) {
      scopes.add({ zoom, axes })
    }
  })
  return scopes
}

function restoreZoom(chart: EChartsType, model: Model, ranges: GroupState['ranges']) {
  const batch = []
  for (const { zoom, axes } of zoomScopes(model)) {
    const range = ranges.get(axes[0]!)
    if (!range || !axes.every((key) => {
      const other = ranges.get(key)
      return other?.start === range.start && other.end === range.end
    })) {
      continue
    }
    const current = zoom.getPercentRange()
    if (current?.[0] !== range.start || current[1] !== range.end) {
      batch.push({ dataZoomIndex: zoom.componentIndex, ...range })
    }
  }
  if (batch.length) {
    chart.dispatchAction({ type: 'dataZoom', batch }, { silent: true })
  }
}

function restoreLegend(chart: EChartsType, model: Model, selected: GroupState['selected']) {
  const select: { name: string }[] = []
  const unselect: { name: string }[] = []
  model.eachComponent('legend', (component) => {
    const legend = component as Legend
    for (const item of legend.getData()) {
      const name = item.get('name')
      const value = selected.get(name)
      if (value != null && value !== legend.isSelected(name)) {
        const batch = value ? select : unselect
        batch.push({ name })
      }
    }
  })
  if (select.length) {
    chart.dispatchAction({ type: 'legendSelect', batch: select }, { silent: true })
  }
  if (unselect.length) {
    chart.dispatchAction({ type: 'legendUnSelect', batch: unselect }, { silent: true })
  }
}

/** 实时联动仍由 ECharts 负责；只为晚加入或重建的成员保留交互结果，不持有实例或系列数据。 */
export function bindGroupState(chart: EChartsType, group?: string): () => void {
  if (!group) {
    return () => {}
  }
  const engine = chart as unknown as { getModel: () => Model }
  const state: GroupState = groups.get(group) ?? { members: new Set(), ranges: new Map(), selected: new Map() }
  const keys: MemberKeys = { axes: new Set(), legends: new Set() }
  const initial = engine.getModel()
  collectKeys(initial, keys)
  if (state.ranges.size) {
    restoreZoom(chart, initial, state.ranges)
  }
  if (state.selected.size) {
    restoreLegend(chart, initial, state.selected)
  }

  function refresh() {
    collectKeys(engine.getModel(), keys)
    pruneGroup(state)
  }

  function onUpdated() {
    // setOption 没有动作载荷；缩放、指针等高频动作不改变成员结构。
    const payload = engine.getModel().getUpdatePayload()
    if (!payload || payload.type === 'resize' || payload.type === 'timelineChange' || payload.type === 'restore' || payload.newOption) {
      refresh()
    }
  }

  // 延迟更新可能与下一次动作合并，此时不会单独收到配置更新事件。
  function saveRange(key: string, range: ZoomRange) {
    if (!keys.axes.has(key)) {
      refresh()
    }
    state.ranges.set(key, range)
  }

  function onZoom(event: unknown) {
    const payload = event as { batch?: ZoomQuery[], escapeConnect?: boolean }
    if (payload.escapeConnect) {
      return
    }
    const model = engine.getModel()
    if (payload.batch) {
      payload.batch.forEach(query => captureZoom(model, query, saveRange))
    }
    else {
      captureZoom(model, event as ZoomQuery, saveRange)
    }
  }

  function onLegend(event: unknown) {
    const payload = event as { selected: Selection, batch?: { selected: Selection }[] }
    const latest = payload.batch ? payload.batch[payload.batch.length - 1] : payload
    if (latest) {
      const names = Object.keys(latest.selected)
      if (names.length !== keys.legends.size || names.some(name => !keys.legends.has(name))) {
        refresh()
      }
      for (const name of names) {
        if (keys.legends.has(name)) {
          state.selected.set(name, latest.selected[name]!)
        }
      }
    }
  }

  groups.set(group, state)
  state.members.add(keys)
  refreshers.set(chart, refresh)
  chart.on('updated', onUpdated)
  chart.on('datazoom', onZoom)
  legendEvents.forEach(name => chart.on(name, onLegend))
  let bound = true
  return () => {
    if (!bound) {
      return
    }
    bound = false
    refreshers.delete(chart)
    chart.off('updated', onUpdated)
    chart.off('datazoom', onZoom)
    legendEvents.forEach(name => chart.off(name, onLegend))
    state.members.delete(keys)
    if (state.members.size === 0) {
      groups.delete(group)
    }
    else {
      pruneGroup(state)
    }
  }
}
