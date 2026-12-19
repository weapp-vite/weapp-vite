import type { EChartsEngine } from './types'

// 只在图表模块注册时赋值。画布读取此绑定不应静态导入 echarts/core。
export const defaultEngine: { current?: EChartsEngine } = {}
