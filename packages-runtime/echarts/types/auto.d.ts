export { defineEChartsOptions } from '../dist/core.mjs'
export { provideEChartsCanvasBudget, provideZRender } from '../dist/injection.mjs'
export {
  createEChartsInspector,
  createEChartsOverlay,
  createEChartsStream,
  createEChartsTooltip,
  createHeatmapIndex,
  createScatterIndex,
  dispatchMouseEvent,
  layoutEChartsTooltip,
} from '../dist/platform.mjs'
export { default as ECharts } from './component.js'
export * from 'echarts'
