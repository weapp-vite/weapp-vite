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
interface GroupState {
  count: number
  ranges: Map<string, ZoomRange>
  selected: Map<string, boolean>
}

const groups = new Map<string, GroupState>()
const legendEvents = ['legendselectchanged', 'legendselected', 'legendunselected', 'legendselectall', 'legendinverseselect']

function eachAxis(zoom: Zoom, visit: (key: string) => void) {
  zoom.eachTargetAxis((dimension, index) => {
    const id = zoom.getAxisModel(dimension, index).option.id
    visit(`${dimension}:${id == null ? index : `#${id}`}`)
  })
}

function captureZoom(model: Model, query: ZoomQuery, ranges: GroupState['ranges']) {
  // 只读取本次动作命中的控件，使用换算后的百分比，兼容按值缩放和只更新一端的动作。
  model.eachComponent({ mainType: 'dataZoom', query }, (component) => {
    const zoom = component as Zoom
    const range = zoom.getPercentRange()
    if (range) {
      const [start, end] = range
      const snapshot = { start, end }
      eachAxis(zoom, key => ranges.set(key, snapshot))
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
  const state: GroupState = groups.get(group) ?? { count: 0, ranges: new Map(), selected: new Map() }
  if (state.ranges.size) {
    restoreZoom(chart, engine.getModel(), state.ranges)
  }
  if (state.selected.size) {
    restoreLegend(chart, engine.getModel(), state.selected)
  }

  function onZoom(event: unknown) {
    const payload = event as { batch?: ZoomQuery[], escapeConnect?: boolean }
    if (payload.escapeConnect) {
      return
    }
    const model = engine.getModel()
    if (payload.batch) {
      payload.batch.forEach(query => captureZoom(model, query, state.ranges))
    }
    else {
      captureZoom(model, event as ZoomQuery, state.ranges)
    }
  }

  function onLegend(event: unknown) {
    const payload = event as { selected: Selection, batch?: { selected: Selection }[] }
    const latest = payload.batch ? payload.batch[payload.batch.length - 1] : payload
    if (latest) {
      for (const name of Object.keys(latest.selected)) {
        state.selected.set(name, latest.selected[name]!)
      }
    }
  }

  groups.set(group, state)
  state.count++
  chart.on('datazoom', onZoom)
  legendEvents.forEach(name => chart.on(name, onLegend))
  let bound = true
  return () => {
    if (!bound) {
      return
    }
    bound = false
    chart.off('datazoom', onZoom)
    legendEvents.forEach(name => chart.off(name, onLegend))
    if (--state.count === 0) {
      groups.delete(group)
    }
  }
}
