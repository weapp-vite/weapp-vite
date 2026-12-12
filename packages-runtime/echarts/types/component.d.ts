// eslint-disable-next-line wevu/no-risky-api
import type { DefineComponent } from 'vue'
import type { EChartsInstance, EChartsProps } from './shared.js'

declare const component: DefineComponent<EChartsProps, EChartsInstance>

export default component
export { component as ECharts }
