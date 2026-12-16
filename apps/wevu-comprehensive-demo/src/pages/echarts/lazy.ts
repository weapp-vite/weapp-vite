import { canvasEngine, registerEChartsModules } from '@wevu/echarts/core'
import { PieChart } from 'echarts/charts'
import { CanvasRenderer } from 'echarts/renderers'

registerEChartsModules([CanvasRenderer, PieChart])

export { canvasEngine }
