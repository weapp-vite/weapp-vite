import type { EChartsOption } from '@wevu/echarts'
import { defineEChartsOptions, getMap, registerMap } from '@wevu/echarts/core'

interface Example {
  id: string
  name: string
  title: string
  create: () => EChartsOption
  batch?: (offset: number) => number[][]
  detail?: (index: number) => EChartsOption
  disableScroll?: boolean
  themeHint?: string
  sharedLegend?: number | string[]
}

export const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const visits = [42, 75, 58, 92, 67, 103, 86]
const grid = { left: 40, right: 24, top: 26, bottom: 36 }
const channels = ['搜索', '推荐', '社群', '广告', '直接访问']
const shares = [36, 27, 18, 12, 7]
const teams = ['产品', '设计', '研发', '运营', '市场']
const stores = ['东街', '南站', '西湖', '北门', '中心']
const visitorTypes = ['新访客', '老访客']
const waitMinutes = [0, 6, 9, 10, 11, 12, 14, 17, 18, 19, 20, 21, 22, 24, 25, 25, 26, 28, 29, 30, 32, 35, 39, 50, 59]
const areas = ['北园', '西园', '中心', '东园', '南园']

export const batchSize = 64
export const trafficBreak = { start: 150, end: 850 }

export function trafficWindow(overview: boolean) {
  return defineEChartsOptions({
    grid: { ...grid, bottom: overview ? 42 : 80 },
    dataZoom: overview
      ? []
      : [{
          type: 'slider' as const,
          xAxisIndex: 0,
          startValue: 120,
          endValue: 167,
          minValueSpan: 11,
          bottom: 8,
          height: 32,
          handleSize: '110%',
          realtime: false,
          showDetail: false,
        }],
  })
}

function hourlyTraffic(day: number, hour: number) {
  const peak = Math.max(0, 1 - Math.abs(hour - 14) / 9)
  return Math.round(peak * (day < 5 ? 90 : 140)) + (day * 24 + hour) * 17 % 23
}

function scatterBatch(offset: number) {
  return Array.from({ length: batchSize }, (_, i) => {
    const sample = offset + i
    const minutes = 1 + ((sample * 137) % 580) / 10
    const pages = Math.round(minutes * 0.55 + 1 + (sample * 31 % 97) / 6)
    return [minutes, pages]
  })
}

function hierarchy() {
  return [
    {
      name: '内容',
      children: [
        { name: '图文', value: 24 },
        { name: '视频', value: 18 },
      ],
    },
    {
      name: '商品',
      children: [
        { name: '新品', value: 17 },
        { name: '热销', value: 14 },
      ],
    },
    {
      name: '服务',
      children: [
        { name: '咨询', value: 16 },
        { name: '售后', value: 11 },
      ],
    },
  ]
}

function connections() {
  return [
    { source: 0, target: 1, value: 12 },
    { source: 0, target: 2, value: 22 },
    { source: 1, target: 2, value: 15 },
    { source: 2, target: 3, value: 10 },
    { source: 3, target: 4, value: 18 },
    { source: 4, target: 0, value: 8 },
  ]
}

function campusMap() {
  const name = 'wevu-campus'
  if (!getMap(name)) {
    const polygons = [
      [
        [0, 4],
        [2, 6],
        [6, 5],
        [5, 4],
      ],
      [
        [0, 4],
        [2, 4],
        [2, 2],
        [0, 1],
      ],
      [
        [2, 4],
        [5, 4],
        [4, 2],
        [2, 2],
      ],
      [
        [5, 4],
        [6, 5],
        [7, 2],
        [4, 2],
      ],
      [
        [0, 1],
        [2, 2],
        [7, 2],
        [5, 0],
        [2, 0],
      ],
    ]
    registerMap(name, {
      type: 'FeatureCollection',
      features: polygons.map((points, index) => ({
        type: 'Feature',
        properties: { name: areas[index]! },
        geometry: { type: 'Polygon', coordinates: [[...points, points[0]!]] },
      })),
    })
  }
  return name
}

const examples: Example[] = [
  {
    id: 'radar',
    name: '雷达图',
    title: '服务体验评分',
    create: () =>
      defineEChartsOptions({
        radar: {
          radius: '66%',
          indicator: ['响应', '质量', '交付', '支持', '成本', '稳定'].map(name => ({ name, max: 100 })),
        },
        series: [
          {
            type: 'radar',
            areaStyle: { opacity: 0.24 },
            data: [{ value: [94, 81, 88, 65, 79, 92] }, { value: [62, 90, 65, 87, 55, 72] }],
          },
        ],
      }),
  },
  {
    id: 'gauge',
    name: '仪表盘',
    title: '本月目标完成率',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'gauge',
            radius: '84%',
            progress: { show: true },
            detail: { formatter: '{value}%', fontSize: 24 },
            data: [{ value: 78 }],
          },
        ],
      }),
  },
  {
    id: 'funnel',
    name: '漏斗图',
    title: '下单转化路径',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'funnel',
            top: 16,
            bottom: 16,
            gap: 3,
            minSize: '26%',
            label: { position: 'inside' },
            data: ['浏览', '收藏', '加购', '下单', '支付'].map((name, i) => ({
              name,
              value: [100, 78, 51, 32, 24][i],
            })),
          },
        ],
      }),
  },
  {
    id: 'heatmap',
    name: '热力图',
    title: '一周访问量 · 点击色块筛选',
    themeHint: '换肤保留选中区间',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, top: 48, right: 14 },
        xAxis: { type: 'category', data: days, splitArea: { show: true } },
        yAxis: { type: 'category', data: ['08时', '11时', '14时', '17时', '20时'] },
        visualMap: {
          type: 'piecewise',
          orient: 'horizontal',
          left: 'center',
          top: 4,
          itemGap: 16,
          itemHeight: 18,
          pieces: [
            { lt: 30, label: '低于30', color: '#9bd4f0' },
            { gte: 30, lt: 70, label: '30–69', color: '#4284da' },
            { gte: 70, label: '70以上', color: '#3730a3' },
          ],
          outOfRange: { color: '#d5d9df' },
        },
        series: [
          {
            type: 'heatmap',
            itemStyle: { borderWidth: 3, borderColor: '#fff' },
            data: Array.from({ length: 35 }, (_, i) => [i % 7, Math.floor(i / 7), (i * 37 + i * i) % 101]),
          },
        ],
      }),
  },
  {
    id: 'scatter',
    name: '散点图',
    title: '停留时间与浏览页数',
    batch: scatterBatch,
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { min: 0, max: 60 },
        yAxis: { min: 0, max: 50 },
        series: [
          {
            type: 'scatter',
            symbolSize: 6,
            progressive: batchSize,
            progressiveThreshold: 1,
            data: scatterBatch(0),
          },
        ],
      }),
  },
  {
    id: 'effect-scatter',
    name: '涟漪散点',
    title: '重点门店分布',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { max: 100 },
        yAxis: { max: 100 },
        series: [
          {
            type: 'effectScatter',
            symbolSize: 15,
            rippleEffect: { scale: 3 },
            data: [
              [15, 40],
              [30, 75],
              [45, 28],
              [68, 60],
              [83, 80],
            ],
          },
        ],
      }),
  },
  {
    id: 'candlestick',
    name: 'K 线图',
    title: '一周开盘、收盘与高低价',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: days },
        yAxis: { scale: true },
        series: [
          {
            type: 'candlestick',
            data: [
              [20, 26, 18, 28],
              [26, 23, 20, 30],
              [23, 27, 21, 29],
              [27, 33, 24, 35],
              [33, 29, 26, 36],
              [29, 31, 28, 34],
              [31, 36, 29, 39],
            ],
          },
        ],
      }),
  },
  {
    id: 'boxplot',
    name: '箱线图',
    title: '各渠道配送用时分布',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: channels },
        yAxis: {},
        series: [
          {
            type: 'boxplot',
            data: [
              [8, 15, 22, 30, 38],
              [12, 22, 28, 37, 55],
              [11, 18, 30, 32, 45],
              [6, 18, 20, 29, 35],
              [9, 13, 17, 24, 30],
            ],
          },
        ],
      }),
  },
  {
    id: 'graph',
    name: '关系图',
    title: '跨团队协作网络',
    disableScroll: true,
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'graph',
            layout: 'circular',
            roam: true,
            scaleLimit: { min: 0.6, max: 5 },
            top: 32,
            bottom: 32,
            symbolSize: 42,
            label: { show: true, color: '#fff' },
            lineStyle: { width: 2, curveness: 0.12 },
            data: teams.map(name => ({ name })),
            links: connections(),
          },
        ],
      }),
  },
  {
    id: 'chord',
    name: '弦图',
    title: '团队间需求流转',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'chord',
            radius: ['63%', '72%'],
            label: { show: true },
            data: teams.map(name => ({ name })),
            links: connections(),
          },
        ],
      }),
  },
  {
    id: 'sankey',
    name: '桑基图',
    title: '流量来源与去向',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'sankey',
            left: 14,
            right: 50,
            top: 20,
            bottom: 20,
            nodeWidth: 14,
            nodeGap: 18,
            lineStyle: { color: 'gradient', opacity: 0.4 },
            data: ['搜索', '社群', '首页', '详情', '下单', '离开'].map(name => ({ name })),
            links: [
              { source: '搜索', target: '首页', value: 60 },
              { source: '社群', target: '首页', value: 40 },
              { source: '首页', target: '详情', value: 75 },
              { source: '首页', target: '离开', value: 25 },
              { source: '详情', target: '下单', value: 35 },
              { source: '详情', target: '离开', value: 40 },
            ],
          },
        ],
      }),
  },
  {
    id: 'tree',
    name: '树图',
    title: '站点内容结构',
    disableScroll: true,
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'tree',
            roam: true,
            scaleLimit: { min: 0.6, max: 5 },
            left: 50,
            right: 54,
            top: 14,
            bottom: 14,
            symbolSize: 9,
            initialTreeDepth: -1,
            label: { position: 'left' },
            leaves: { label: { position: 'right' } },
            data: [{ name: '首页', children: hierarchy() }],
          },
        ],
      }),
  },
  {
    id: 'treemap',
    name: '矩形树图',
    title: '内容访问量分布',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'treemap',
            width: '92%',
            height: '88%',
            roam: false,
            breadcrumb: { show: false },
            levels: [{ itemStyle: { gapWidth: 4 } }, { itemStyle: { gapWidth: 2 } }],
            data: hierarchy(),
          },
        ],
      }),
  },
  {
    id: 'sunburst',
    name: '旭日图',
    title: '内容分层占比',
    create: () =>
      defineEChartsOptions({
        series: [{ type: 'sunburst', radius: ['12%', '88%'], label: { rotate: 0 }, data: hierarchy() }],
      }),
  },
  {
    id: 'parallel',
    name: '平行坐标',
    title: '五个团队的指标对比',
    create: () =>
      defineEChartsOptions({
        parallel: { left: 34, right: 34, top: 44, bottom: 24 },
        parallelAxis: ['响应', '质量', '交付', '成本'].map((name, dim) => ({ dim, name, max: 100 })),
        series: [
          {
            type: 'parallel',
            lineStyle: { width: 2 },
            data: [
              [35, 85, 67, 52],
              [72, 64, 88, 33],
              [90, 92, 43, 74],
              [66, 34, 87, 64],
              [21, 64, 55, 96],
            ],
          },
        ],
      }),
  },
  {
    id: 'theme-river',
    name: '主题河流',
    title: '一周内容热度变化',
    create: () =>
      defineEChartsOptions({
        singleAxis: {
          type: 'time',
          left: 28,
          right: 28,
          top: 22,
          bottom: 36,
          axisLabel: { formatter: '{MM}/{dd}' },
        },
        series: [
          {
            type: 'themeRiver',
            label: { show: false },
            data: ['图文', '视频', '直播'].flatMap((name, i) =>
              visits.map((_, j): [string, number, string] => [
                `2026-01-0${j + 1}`,
                visits[(j + i * 2) % 7]!,
                name,
              ]),
            ),
          },
        ],
      }),
  },
  {
    id: 'map',
    name: '地图',
    title: '园区客流 · 示意地图',
    disableScroll: true,
    create: () =>
      defineEChartsOptions({
        visualMap: { show: false, min: 0, max: 100, inRange: { color: ['#dbeafe', '#5275d5'] } },
        series: [
          {
            type: 'map',
            map: campusMap(),
            roam: true,
            scaleLimit: { min: 0.6, max: 5 },
            top: 16,
            bottom: 16,
            label: { show: true },
            itemStyle: { borderColor: '#fff', borderWidth: 2 },
            data: areas.map((name, i) => ({ name, value: [32, 68, 95, 44, 21][i] })),
          },
        ],
      }),
  },
  {
    id: 'lines',
    name: '路径图',
    title: '园区接驳线路',
    disableScroll: true,
    create: () =>
      defineEChartsOptions({
        geo: {
          map: campusMap(),
          roam: true,
          scaleLimit: { min: 0.6, max: 5 },
          top: 16,
          bottom: 16,
          label: { show: true },
          itemStyle: { areaColor: '#edf2fc', borderColor: '#bbcbe9' },
        },
        series: [
          {
            type: 'lines',
            coordinateSystem: 'geo',
            zlevel: 1,
            effect: { show: true, symbol: 'arrow', symbolSize: 9, period: 3, trailLength: 0.18 },
            symbol: ['circle', 'arrow'],
            symbolSize: 9,
            lineStyle: { color: '#355cd5', opacity: 0.9, curveness: 0.22, width: 3 },
            data: [
              {
                coords: [
                  [1, 3],
                  [3, 5],
                ],
              },
              {
                coords: [
                  [3, 5],
                  [5.6, 3],
                ],
              },
              {
                coords: [
                  [5.6, 3],
                  [3, 1],
                ],
              },
              {
                coords: [
                  [3, 1],
                  [1, 3],
                ],
              },
            ],
          },
        ],
      }),
  },
  {
    id: 'pictorial-bar',
    name: '象形柱图',
    title: '每日任务完成量',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: days },
        yAxis: {},
        series: [
          {
            type: 'pictorialBar',
            symbol: 'roundRect',
            symbolRepeat: true,
            symbolSize: [21, 8],
            symbolMargin: 2,
            data: visits,
          },
        ],
      }),
  },
  {
    id: 'custom',
    name: '自定义',
    title: '项目排期 · 区间条',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, left: 48 },
        xAxis: { min: 0, max: 14 },
        yAxis: { type: 'category', data: ['上线', '验收', '开发', '设计'] },
        series: [
          {
            type: 'custom',
            renderItem: (_, api) => {
              const [x, y] = api.coord([api.value(1), api.value(0)])
              const [end] = api.coord([api.value(2), api.value(0)])
              return {
                type: 'rect',
                shape: { x, y: y! - 10, width: end! - x!, height: 20, r: 5 },
                style: { fill: '#516bd8' },
              }
            },
            encode: { x: [1, 2], y: 0 },
            data: [
              [3, 0, 4],
              [2, 3, 10],
              [1, 9, 12],
              [0, 12, 14],
            ],
          },
        ],
      }),
  },
  {
    id: 'line',
    name: '折线图',
    title: '每日访问趋势',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: days },
        yAxis: {},
        series: [{ type: 'line', smooth: true, areaStyle: { opacity: 0.14 }, data: visits }],
      }),
  },
  {
    id: 'bar',
    name: '柱状图',
    title: '每日访问量',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: days },
        yAxis: {},
        series: [{ type: 'bar', barMaxWidth: 28, data: visits }],
      }),
  },
  {
    id: 'pie',
    name: '饼图',
    title: '访问渠道占比',
    create: () =>
      defineEChartsOptions({
        series: [
          { type: 'pie', radius: '69%', data: channels.map((name, i) => ({ name, value: shares[i] })) },
        ],
      }),
  },
  {
    id: 'polar-bar',
    name: '极坐标柱',
    title: '七日访问量 · 径向对比',
    create: () =>
      defineEChartsOptions({
        polar: { radius: ['14%', '76%'] },
        angleAxis: { type: 'category', data: days, startAngle: 90 },
        radiusAxis: { max: 120, splitNumber: 3, axisLabel: { show: false } },
        series: [{ type: 'bar', coordinateSystem: 'polar', data: visits, roundCap: true, colorBy: 'data' }],
      }),
  },
  {
    id: 'calendar-heatmap',
    name: '日历热力',
    title: '一月活跃度 · 颜色越深越活跃',
    create: () =>
      defineEChartsOptions({
        calendar: {
          range: '2026-01',
          top: 30,
          bottom: 12,
          left: 36,
          right: 16,
          cellSize: ['auto', 'auto'],
          dayLabel: { firstDay: 1, nameMap: ['日', '一', '二', '三', '四', '五', '六'] },
          yearLabel: { show: false },
          monthLabel: { show: false },
          splitLine: { show: false },
          itemStyle: { borderWidth: 2 },
        },
        visualMap: { show: false, min: 0, max: 100, inRange: { color: ['#e8f5f1', '#68c6ad', '#126f68'] } },
        series: [
          {
            type: 'heatmap',
            coordinateSystem: 'calendar',
            label: { show: true, formatter: ({ dataIndex }) => String(dataIndex + 1) },
            data: Array.from({ length: 31 }, (_, i) => [
              `2026-01-${String(i + 1).padStart(2, '0')}`,
              (i * 17 + 23) % 101,
            ]),
          },
        ],
      }),
  },
  {
    id: 'matrix-pie',
    sharedLegend: visitorTypes,
    name: '矩阵饼图',
    title: '各渠道新老访客占比',
    create: () =>
      defineEChartsOptions({
        legend: { top: 2, data: visitorTypes },
        matrix: {
          left: 8,
          right: 8,
          top: 40,
          bottom: 8,
          x: { data: ['一月', '二月', '三月'], levelSize: 30 },
          y: { data: ['搜索', '社群'], levelSize: 44 },
        },
        series: [36, 52, 69, 72, 47, 28].map((value, index) => ({
          type: 'pie' as const,
          coordinateSystem: 'matrix',
          coord: [index % 3, Math.floor(index / 3)],
          radius: ['30%', '70%'],
          label: { show: false },
          data: [
            { name: visitorTypes[0], value },
            { name: visitorTypes[1], value: 100 - value },
          ],
        })),
      }),
  },
  {
    id: 'waterfall',
    name: '瀑布图',
    title: '月度收支 · 余额变化',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: ['期初', '收入', '采购', '运费', '退款', '结余'] },
        yAxis: {},
        series: [
          {
            type: 'bar',
            stack: 'balance',
            silent: true,
            itemStyle: { color: 'transparent' },
            data: [0, 80, 105, 90, 78, 0],
          },
          {
            type: 'bar',
            stack: 'balance',
            itemStyle: { color: '#207d76' },
            data: [80, 60, '-', '-', '-', 78],
          },
          {
            type: 'bar',
            stack: 'balance',
            itemStyle: { color: '#d97742' },
            data: ['-', '-', 35, 15, 12, '-'],
          },
        ],
      }),
  },
  {
    id: 'rose',
    name: '玫瑰图',
    title: '渠道贡献 · 南丁格尔玫瑰图',
    create: () =>
      defineEChartsOptions({
        series: [
          {
            type: 'pie',
            roseType: 'area',
            radius: ['15%', '72%'],
            itemStyle: { borderRadius: 6 },
            data: channels.map((name, index) => ({ name, value: shares[index] })),
          },
        ],
      }),
  },
  {
    id: 'threshold-line',
    name: '阈值折线',
    title: '每日访问量 · 超过 80 标红',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: { type: 'category', data: days },
        yAxis: { type: 'value' },
        visualMap: {
          show: false,
          dimension: 1,
          min: 0,
          max: 120,
          pieces: [
            { gte: 0, lte: 80, color: '#405bc7' },
            { gt: 80, lte: 120, color: '#d94841' },
          ],
        },
        series: [
          {
            type: 'line',
            data: visits.map((value, index) => [index, value]),
            symbolSize: 8,
            markLine: {
              silent: true,
              symbol: 'none',
              label: { position: 'insideEndTop', formatter: '阈值 80' },
              lineStyle: { color: '#a54642' },
              data: [{ yAxis: 80 }],
            },
          },
        ],
      }),
  },
  {
    id: 'bubble',
    name: '气泡图',
    title: '投放与成交 · 拖动筛选客流',
    themeHint: '换肤保留客流范围',
    disableScroll: true,
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, top: 38, right: 48, bottom: 78 },
        xAxis: { name: '投放', max: 100 },
        yAxis: { name: '成交', max: 100 },
        visualMap: {
          type: 'continuous',
          calculable: true,
          orient: 'horizontal',
          left: 'center',
          bottom: 6,
          itemWidth: 16,
          itemHeight: 164,
          dimension: 2,
          min: 10,
          max: 100,
          inRange: { symbolSize: [10, 42], color: ['#4bb6ae', '#405bc7'] },
          outOfRange: { color: '#b5bec9', opacity: 0.35, symbolSize: 8 },
        },
        series: [
          {
            type: 'scatter',
            data: [
              [10, 20, 18],
              [22, 48, 56],
              [36, 28, 72],
              [40, 64, 32],
              [58, 50, 90],
              [65, 76, 60],
              [81, 32, 40],
              [86, 85, 100],
            ],
          },
        ],
      }),
  },
  {
    id: 'stacked-area',
    sharedLegend: 3,
    name: '堆叠面积',
    title: '一周流量来源构成',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, top: 46 },
        legend: { top: 4 },
        xAxis: { type: 'category', data: days, boundaryGap: false },
        yAxis: { type: 'value' },
        series: [
          { name: '搜索', type: 'line', stack: 'visits', areaStyle: {}, data: visits },
          { name: '推荐', type: 'line', stack: 'visits', areaStyle: {}, data: [23, 35, 42, 33, 49, 38, 61] },
          { name: '社群', type: 'line', stack: 'visits', areaStyle: {}, data: [15, 18, 11, 25, 22, 30, 29] },
        ],
      }),
  },
  {
    id: 'dual-axis',
    sharedLegend: 2,
    name: '双轴图',
    title: '每日访问量与转化率',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, top: 46, right: 48 },
        legend: { top: 4 },
        xAxis: { type: 'category', data: days },
        yAxis: [
          { type: 'value', max: 120, interval: 30 },
          { type: 'value', max: 12, interval: 3, axisLabel: { formatter: '{value}%' } },
        ],
        series: [
          { name: '访问量', type: 'bar', barMaxWidth: 22, data: visits },
          {
            name: '转化率',
            type: 'line',
            yAxisIndex: 1,
            symbolSize: 8,
            itemStyle: { color: '#d97742' },
            data: [5, 6, 8, 4, 7, 9, 11],
          },
        ],
      }),
  },
  {
    id: 'axis-break',
    themeHint: '换肤保留断轴状态',
    name: '断轴柱图',
    title: '活动日流量 · 对照完整刻度',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, left: 48 },
        xAxis: { type: 'category', data: days },
        yAxis: {
          type: 'value',
          max: 1000,
          breaks: [{ ...trafficBreak, gap: 18 }],
          breakArea: { expandOnClick: true },
        },
        series: [
          {
            type: 'bar',
            data: [76, 92, 84, 956, 120, 98, 73],
            barMaxWidth: 24,
            label: { show: true, position: 'top' },
          },
        ],
      }),
  },
  {
    id: 'jitter',
    name: '抖动散点',
    title: '各时段订单耗时（分钟）',
    create: () =>
      defineEChartsOptions({
        grid,
        xAxis: {
          type: 'category',
          data: ['早餐', '午餐', '下午茶', '晚餐'],
          jitter: 52,
          jitterOverlap: false,
        },
        yAxis: { type: 'value', max: 50 },
        series: [
          {
            type: 'scatter',
            symbolSize: 8,
            itemStyle: { opacity: 0.72 },
            data: [12, 29, 18, 34].flatMap((base, slot) =>
              Array.from({ length: 22 }, (_, i) => [slot, base + ((i * 7) % 17) - 8]),
            ),
          },
        ],
      }),
  },
  {
    id: 'ranking',
    name: '排名变化',
    title: '季度渠道排名 · 越高越靠前',
    create: () =>
      defineEChartsOptions({
        grid: { ...grid, right: 56 },
        xAxis: { type: 'category', boundaryGap: false, data: ['一季度', '二季度', '三季度', '四季度'] },
        yAxis: { type: 'value', min: 1, max: 4, interval: 1, inverse: true },
        series: [
          [2, 1, 3, 2],
          [1, 3, 2, 1],
          [4, 2, 1, 3],
          [3, 4, 4, 4],
        ].map((data, index) => ({
          name: channels[index],
          type: 'line' as const,
          data,
          smooth: 0.3,
          symbolSize: 9,
          endLabel: { show: true, formatter: '{a}' },
          labelLayout: { moveOverlap: 'shiftY' as const },
        })),
      }),
  },
  {
    id: 'timeline',
    themeHint: '切换主题保留当前月份',
    name: '时间轴',
    title: '月度销量 · 点击月份切换',
    create: () =>
      defineEChartsOptions({
        baseOption: {
          timeline: {
            axisType: 'category',
            data: ['一月', '二月', '三月', '四月'],
            bottom: 6,
            left: 12,
            right: 12,
            autoPlay: false,
          },
          grid: { ...grid, bottom: 76 },
          xAxis: { type: 'category', data: ['华东', '华南', '华中', '西南'] },
          yAxis: { type: 'value', max: 120 },
          series: [{ type: 'bar', barMaxWidth: 32, colorBy: 'data', label: { show: true, position: 'top' } }],
        },
        options: [
          { series: [{ data: [35, 62, 43, 76] }] },
          { series: [{ data: [72, 45, 68, 52] }] },
          { series: [{ data: [90, 80, 55, 72] }] },
          { series: [{ data: [105, 96, 81, 88] }] },
        ],
      }),
  },
  {
    id: 'graph-overview',
    name: '缩略导航',
    title: '配送网络 · 拖动或双指缩放',
    disableScroll: true,
    create: () => {
      const data = Array.from({ length: 25 }, (_, i) => ({
        name: `${String.fromCharCode(65 + Math.floor(i / 5))}${i % 5 + 1}`,
        x: i % 5 * 100,
        y: Math.floor(i / 5) * 70,
        itemStyle: { color: i === 12 ? '#e98036' : '#405bc7' },
      }))
      const links = data.flatMap((_, i) => [
        ...(i % 5 < 4 ? [{ source: i, target: i + 1 }] : []),
        ...(i < 20 ? [{ source: i, target: i + 5 }] : []),
      ])
      return defineEChartsOptions({
        thumbnail: {
          seriesIndex: 0,
          right: 6,
          bottom: 6,
          width: '28%',
          height: '28%',
          itemStyle: { color: '#fff', borderColor: '#94a3b8', borderWidth: 1 },
          windowStyle: { color: '#93c5fd', borderColor: '#1d4ed8', opacity: 0.55 },
        },
        series: [{
          type: 'graph',
          layout: 'none',
          roam: true,
          zoom: 1.6,
          scaleLimit: { min: 1, max: 3 },
          left: '10%',
          right: '10%',
          top: '10%',
          bottom: '10%',
          symbolSize: 26,
          nodeScaleRatio: 0,
          label: { show: true, color: '#fff', fontSize: 11 },
          lineStyle: { color: '#94a3b8', width: 2 },
          data,
          links,
        }],
      })
    },
  },
  {
    id: 'slider',
    name: '区间滑块',
    title: '小时客流 · 拖动下方滑块',
    disableScroll: true,
    create: () => {
      const rows = Array.from({ length: 7 * 24 }, (_, i) => {
        const hour = i % 24
        const day = Math.floor(i / 24)
        return [`${days[day]} ${hour}时`, hourlyTraffic(day, hour)]
      })
      return defineEChartsOptions({
        ...trafficWindow(false),
        dataset: { sourceHeader: false, source: rows },
        xAxis: { type: 'category', axisLabel: { hideOverlap: true } },
        yAxis: { type: 'value' },
        series: [{
          type: 'line',
          showSymbol: false,
          areaStyle: { opacity: 0.15 },
          encode: { x: 0, y: 1 },
        }],
      })
    },
  },
  {
    id: 'drilldown',
    name: '客流下钻',
    title: '每周客流 · 点击柱子查看明细',
    create: () => defineEChartsOptions({
      grid: { ...grid, left: 48 },
      xAxis: { type: 'category', data: days },
      yAxis: { type: 'value' },
      series: [{
        type: 'bar',
        barMaxWidth: 30,
        label: { show: true, position: 'top', fontSize: 10 },
        data: [1063, 1080, 1074, 1068, 1085, 1529, 1523],
      }],
    }),
    detail: day => defineEChartsOptions({
      grid,
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, hour) => `${hour}时`) },
      yAxis: { type: 'value' },
      series: [{
        type: 'line',
        areaStyle: { opacity: 0.15 },
        data: Array.from({ length: 24 }, (_, hour) => hourlyTraffic(day, hour)),
      }],
    }),
  },
  {
    id: 'linked-panels',
    name: '双图对照',
    title: '周五与周六 · 轻触对照客流',
    create: () => {
      const dates = [4, 5]
      const hours = Array.from({ length: 24 }, (_, hour) => `${hour}时`)
      return defineEChartsOptions({
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          formatter(params) {
            const points = Array.isArray(params) ? params : [params]
            const rows = points.map(point => `${point.marker ?? ''}${point.seriesName}   ${point.value}`)
            if (points[0]?.seriesIndex === 1) {
              rows.reverse()
            }
            return [points[0]?.name, ...rows].join('\n')
          },
        },
        axisPointer: { link: [{ xAxisIndex: 'all' }] },
        grid: [
          { left: 44, right: 18, top: '13%', height: '30%' },
          { left: 44, right: 18, top: '57%', height: '30%' },
        ],
        xAxis: Array.from(dates, (_, i) => ({
          type: 'category' as const,
          gridIndex: i,
          data: hours,
          boundaryGap: false,
          axisLabel: { show: i === 1, interval: 3 },
        })),
        yAxis: Array.from(dates, (day, i) => ({
          type: 'value' as const,
          gridIndex: i,
          name: days[day],
          nameGap: 8,
          max: 180,
          interval: 90,
        })),
        series: Array.from(dates, (day, i) => ({
          type: 'line' as const,
          name: days[day],
          xAxisIndex: i,
          yAxisIndex: i,
          showSymbol: false,
          areaStyle: { opacity: 0.12 },
          data: hours.map((_, hour) => hourlyTraffic(day, hour)),
        })),
      })
    },
  },
  {
    id: 'sampling',
    name: '万点采样',
    title: '分钟负载 · 拖动滑块查看细节',
    disableScroll: true,
    create: () => {
      const minutesPerDay = 24 * 60
      const samples = Array.from({ length: days.length * minutesPerDay }, (_, minute) => {
        const phase = minute % minutesPerDay / minutesPerDay
        const load = 42 - 23 * Math.cos(phase * 2 * Math.PI) + 6 * Math.sin(minute / 17)
        return [minute, Math.round(load) + (minute % 997 === 0 ? 25 : 0)]
      })
      return defineEChartsOptions({
        grid: { ...grid, bottom: 80 },
        xAxis: {
          type: 'value',
          min: 0,
          max: samples.length - 1,
          splitNumber: 4,
          minInterval: 1,
          axisLabel: {
            hideOverlap: true,
            formatter(value: number) {
              const hour = Math.floor(value / 60) % 24
              return `${days[Math.floor(value / minutesPerDay)]}\n${hour}:${String(value % 60).padStart(2, '0')}`
            },
          },
        },
        yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
        dataZoom: {
          type: 'slider',
          height: 28,
          bottom: 6,
          minValueSpan: 60,
          realtime: false,
          showDetail: false,
          showDataShadow: false,
        },
        series: [{
          type: 'line',
          sampling: 'lttb',
          showSymbol: false,
          lineStyle: { width: 1.5 },
          areaStyle: { opacity: 0.12 },
          data: samples,
        }],
      })
    },
  },
  {
    id: 'annotations',
    name: '峰值标注',
    title: '周六客流 · 轻触查看时段',
    create: () => {
      const hours = Array.from({ length: 24 }, (_, hour) => `${hour}时`)
      return defineEChartsOptions({
        grid: { ...grid, top: 52 },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
        xAxis: { type: 'category', data: hours, axisLabel: { interval: 3 } },
        yAxis: { type: 'value', max: 180 },
        series: [{
          type: 'line',
          name: '客流',
          showSymbol: false,
          data: hours.map((_, hour) => hourlyTraffic(5, hour)),
          markPoint: {
            silent: true,
            symbolSize: 48,
            itemStyle: { color: '#c2410c' },
            label: { color: '#fff', fontSize: 12 },
            data: [{ name: '最高客流', type: 'max' }],
          },
          markArea: {
            silent: true,
            itemStyle: { color: 'rgba(64, 91, 199, 0.13)' },
            label: { position: 'insideBottom', color: '#3048a3' },
            data: [[{ name: '午间', xAxis: '11时' }, { xAxis: '14时' }]],
          },
        }],
      })
    },
  },
  {
    id: 'scroll-legend',
    name: '分页图例',
    title: '小时客流 · 翻页选日期',
    themeHint: '换肤保留图例位置和日期',
    create: () => defineEChartsOptions({
      legend: {
        type: 'scroll',
        selectedMode: 'single',
        top: 6,
        left: 10,
        right: 10,
        itemWidth: 20,
        itemGap: 14,
        inactiveColor: '#838b9b',
        pageIconSize: 18,
        pageButtonItemGap: 10,
      },
      grid: { ...grid, top: 56 },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, i) => `${i}时`), axisLabel: { interval: 3 } },
      yAxis: { type: 'value', max: 180 },
      tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
      color: ['#5374d5', '#249879', '#bf6535', '#9964cb', '#b65789', '#168aa3', '#ba5656'],
      series: days.map((name, day) => ({
        name,
        type: 'line' as const,
        showSymbol: false,
        areaStyle: { opacity: 0.12 },
        data: Array.from({ length: 24 }, (_, hour) => hourlyTraffic(day, hour)),
      })),
    }),
  },
  {
    id: 'percent-stack',
    name: '百分比堆叠',
    title: '访客来源 · 轻触查看占比',
    create: () => {
      const sources = [
        { name: '搜索', counts: [42, 51, 47, 68, 39, 56, 72] },
        { name: '推荐', counts: [31, 24, 42, 35, 41, 58, 64] },
        { name: '社群', counts: [17, 26, 22, 17, 35, 47, 54] },
      ]
      const totals = days.map((_, i) => sources.reduce((sum, source) => sum + source.counts[i]!, 0))
      return defineEChartsOptions({
        grid: { ...grid, left: 50, top: 46 },
        legend: { top: 4, selectedMode: false },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          valueFormatter: value => `${Number(value).toFixed(1)}%`,
        },
        xAxis: { type: 'category', data: days },
        yAxis: { type: 'value', max: 100, interval: 25, axisLabel: { formatter: '{value}%' } },
        series: sources.map(({ name, counts }) => {
          const data = counts.map((count, i) => count / totals[i]! * 100)
          return { name, type: 'bar' as const, stack: 'traffic', barMaxWidth: 28, data }
        }),
      })
    },
  },
  {
    id: 'diverging-bar',
    name: '正负条形图',
    title: '每日客流 · 较上周同期增减',
    create: () => {
      const previous = [56, 57, 65, 92, 78, 80, 74]
      return defineEChartsOptions({
        grid: { left: 44, right: 22, top: 10, bottom: 32 },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
        xAxis: { type: 'value', min: -30, max: 30, interval: 15 },
        yAxis: { type: 'category', inverse: true, data: days, axisLine: { onZero: false } },
        series: [{
          name: '客流变化',
          type: 'bar',
          barMaxWidth: 18,
          label: { show: true, formatter: ({ value }) => Number(value) > 0 ? `+${value}` : `${value}` },
          data: visits.map((count, i) => {
            const value = count - previous[i]!
            return {
              value,
              itemStyle: { color: value < 0 ? '#c56838' : '#5374d5' },
              label: { position: value < 0 ? 'left' as const : 'right' as const },
            }
          }),
        }],
      })
    },
  },
  {
    id: 'step-line',
    name: '阶梯折线',
    title: '分时电价 · 元/千瓦时',
    create: () => {
      const hours = Array.from({ length: 25 }, (_, hour) => `${hour}:00`)
      const prices = hours.map((_, hour) => {
        if (hour < 7 || hour >= 22) {
          return 0.32
        }
        return (hour >= 10 && hour < 12) || hour >= 18 ? 1.08 : 0.68
      })
      return defineEChartsOptions({
        grid: { ...grid, right: 28 },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          valueFormatter: value => `${Number(value).toFixed(2)} 元/千瓦时`,
        },
        xAxis: { type: 'category', boundaryGap: false, data: hours, axisLabel: { interval: 5 } },
        yAxis: { type: 'value', min: 0, max: 1.2, interval: 0.3 },
        series: [{
          name: '电价',
          type: 'line',
          step: 'end',
          showSymbol: false,
          areaStyle: { opacity: 0.12 },
          data: prices,
        }],
      })
    },
  },
  {
    id: 'missing-data',
    name: '缺测折线',
    title: '逐时降雨 · 断线表示缺测',
    create: () => {
      const rainfall = [1.2, 2.8, 1.6, 0, 0.8, '-', '-', 3.2, 4.6, 2.4, 1.8, 0.6, 0]
      const hours = rainfall.map((_, i) => `${i + 6}:00`)
      return defineEChartsOptions({
        grid: { ...grid, right: 28 },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const value = rainfall[point.dataIndex]
            return `${point.name}\n${value === '-' ? '缺测' : `降雨量 ${value} 毫米`}`
          },
        },
        xAxis: { type: 'category', boundaryGap: false, data: hours, axisLabel: { interval: 2 } },
        yAxis: { type: 'value', name: '毫米', min: 0 },
        series: [{
          type: 'line',
          connectNulls: false,
          showAllSymbol: true,
          symbolSize: 7,
          data: rainfall,
        }],
      })
    },
  },
  {
    id: 'pareto',
    name: '帕累托图',
    title: '售后工单 · 原因与累计占比',
    create: () => {
      const tickets = [
        { reason: '物流', count: 54 },
        { reason: '退款', count: 24 },
        { reason: '破损', count: 42 },
        { reason: '错发', count: 8 },
        { reason: '其他', count: 6 },
        { reason: '漏发', count: 16 },
      ].sort((a, b) => b.count - a.count)
      const counts = tickets.map(ticket => ticket.count)
      const total = counts.reduce((sum, count) => sum + count, 0)
      let cumulative = 0
      const percentages = counts.map((count) => {
        cumulative += count
        return cumulative / total * 100
      })
      return defineEChartsOptions({
        grid: { ...grid, top: 46, right: 48 },
        legend: { top: 4, selectedMode: false },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
        xAxis: { type: 'category', data: tickets.map(ticket => ticket.reason) },
        yAxis: [
          { type: 'value', min: 0, max: 60, interval: 12 },
          { type: 'value', min: 0, max: 100, interval: 20, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } },
        ],
        series: [
          {
            name: '工单数',
            type: 'bar',
            barMaxWidth: 26,
            data: counts,
            tooltip: { valueFormatter: value => `${value} 单` },
          },
          {
            name: '累计占比',
            type: 'line',
            yAxisIndex: 1,
            symbolSize: 7,
            data: percentages,
            tooltip: { valueFormatter: value => `${Number(value).toFixed(1)}%` },
          },
        ],
      })
    },
  },
  {
    id: 'temperature-band',
    name: '温度区间带',
    title: '一周气温 · 每日最低与最高温',
    create: () => {
      const lows = [-7, -5, -3, 0, 2, 4, 1]
      const highs = [-2, 0, 4, 6, 9, 12, 8]
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        color: ['#5374d5', '#c56838'],
        legend: { top: 4, selectedMode: false },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
        xAxis: { type: 'category', data: days, boundaryGap: false, axisLine: { onZero: false } },
        yAxis: { type: 'value', axisLabel: { formatter: '{value}°' } },
        series: [
          {
            name: '最低温',
            type: 'line',
            stack: 'temperature',
            data: lows,
            tooltip: { valueFormatter: value => `${value}°C` },
          },
          {
            name: '最高温',
            type: 'line',
            stack: 'temperature',
            stackStrategy: 'all',
            areaStyle: { color: '#5374d5', opacity: 0.18 },
            data: highs.map((high, i) => high - lows[i]!),
            tooltip: { valueFormatter: (_, i) => `${highs[i]}°C` },
          },
        ],
      })
    },
  },
  {
    id: 'population-pyramid',
    name: '人口金字塔',
    title: '社区人口 · 按年龄段对比',
    create: () => defineEChartsOptions({
      grid: { ...grid, left: 62, top: 42 },
      legend: { top: 4, selectedMode: false },
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        confine: true,
        valueFormatter: value => `${Math.abs(Number(value))} 人`,
      },
      xAxis: {
        type: 'value',
        min: -120,
        max: 120,
        interval: 60,
        axisLabel: { formatter: value => `${Math.abs(value)}` },
      },
      yAxis: {
        type: 'category',
        axisLine: { onZero: false },
        data: ['0–14 岁', '15–29 岁', '30–44 岁', '45–59 岁', '60–74 岁', '75 岁以上'],
      },
      series: [
        { name: '男性', type: 'bar', stack: 'population', data: [-72, -93, -112, -85, -56, -21] },
        { name: '女性', type: 'bar', stack: 'population', data: [68, 98, 106, 89, 63, 34] },
      ],
    }),
  },
  {
    id: 'dumbbell',
    name: '哑铃图',
    title: '满意度 · 空心为上月，实心为本月',
    create: () => {
      const scores = [[78, 91], [88, 81], [85, 85], [72, 86], [92, 96]] as const
      return defineEChartsOptions({
        grid,
        xAxis: { type: 'value', min: 70, max: 100, interval: 5 },
        yAxis: { type: 'category', inverse: true, data: stores },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [before, after] = scores[point.dataIndex]!
            const delta = after - before
            const change = delta === 0 ? '持平' : `${delta > 0 ? '+' : ''}${delta} 分`
            return `${stores[point.dataIndex]} · ${change}\n上月 ${before} 分 / 本月 ${after} 分`
          },
        },
        series: [{
          type: 'custom',
          encode: { x: [1, 2], y: 0 },
          data: scores.map(([before, after], i) => [i, before, after]),
          renderItem: (_, api) => {
            const [x1, y] = api.coord([api.value(1), api.value(0)])
            const [x2] = api.coord([api.value(2), api.value(0)])
            return {
              type: 'group',
              children: [
                { type: 'line', shape: { x1, y1: y, x2, y2: y }, style: { stroke: '#8499ce', lineWidth: 3 } },
                { type: 'circle', shape: { cx: x1, cy: y, r: 7 }, style: { fill: '#fff', stroke: '#5374d5', lineWidth: 2 } },
                { type: 'circle', shape: { cx: x2, cy: y, r: 4 }, style: { fill: '#5374d5' } },
              ],
            }
          },
        }],
      })
    },
  },
  {
    id: 'bullet',
    name: '子弹图',
    title: '门店月销量 · 实际与目标',
    create: () => {
      const actual = [86, 68, 75, 0, 102]
      const targets = [80, 90, 75, 60, 95]
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        legend: { top: 4, selectedMode: false },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const i = point.dataIndex
            const gap = actual[i]! - targets[i]!
            const status = gap === 0 ? '刚好达标' : `${gap > 0 ? '超出' : '还差'} ${Math.abs(gap)} 件`
            return `${stores[i]} · ${status}\n实际 ${actual[i]} 件 / 目标 ${targets[i]} 件`
          },
        },
        xAxis: { type: 'value', min: 0, max: 120, interval: 30 },
        yAxis: { type: 'category', inverse: true, data: stores },
        series: [
          {
            name: '实际',
            type: 'bar',
            showBackground: true,
            barWidth: 14,
            data: actual,
          },
          {
            name: '目标',
            type: 'scatter',
            symbol: 'rect',
            symbolSize: [4, 24],
            itemStyle: { color: '#be571f', opacity: 1 },
            data: targets.map((target, i) => [target, i]),
          },
        ],
      })
    },
  },
  {
    id: 'slope',
    name: '斜率图',
    title: '访客来源 · 两月占比变化',
    create: () => {
      const current = [26, 37, 12, 18, 7]
      return defineEChartsOptions({
        grid: { ...grid, left: 94, right: 94 },
        xAxis: { type: 'category', boundaryGap: false, data: ['上月', '本月'], axisTick: { show: false } },
        yAxis: { type: 'value', min: 3, max: 40, show: false },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          order: 'valueDesc',
          valueFormatter: value => `${value}%`,
        },
        series: channels.map((name, i) => ({
          name,
          type: 'line' as const,
          symbolSize: 8,
          label: { show: true, formatter: '{a} {c}%' },
          data: [
            { value: shares[i]!, label: { position: 'left' as const } },
            { value: current[i]!, label: { position: 'right' as const } },
          ],
        })),
      })
    },
  },
  {
    id: 'quadrant',
    name: '四象限图',
    title: '需求优先级 · 横轴成本，纵轴收益',
    create: () => {
      const threshold = 50
      const tasks = [
        { name: '搜索', value: [23, 76] },
        { name: '推荐', value: [78, 70] },
        { name: '换肤', value: [28, 19] },
        { name: '动效', value: [74, 24] },
        { name: '收藏', value: [50, 50] },
      ]
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        xAxis: { type: 'value', min: 0, max: 100, interval: 25 },
        yAxis: { type: 'value', min: 0, max: 100, interval: 25 },
        tooltip: {
          trigger: 'item',
          position: { top: 0, left: 'center' },
          renderMode: 'richText',
          confine: true,
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [cost, benefit] = tasks[point.dataIndex]!.value
            return `${point.name} · ${cost! >= threshold ? '高' : '低'}成本 ${cost} / ${benefit! >= threshold ? '高' : '低'}收益 ${benefit}`
          },
        },
        series: [{
          type: 'scatter',
          symbolSize: 18,
          label: { show: true, position: 'top', formatter: '{b}' },
          markLine: {
            z: 1,
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: '#be571f', type: 'dashed' },
            data: [{ xAxis: threshold }, { yAxis: threshold }],
          },
          data: tasks,
        }],
      })
    },
  },
  {
    id: 'gantt',
    name: '进度甘特图',
    title: '版本排期 · 计划与完成进度',
    create: () => {
      const tasks = [
        { name: '设计', start: 1, end: 3, progress: 100 },
        { name: '开发', start: 3, end: 8, progress: 75 },
        { name: '联调', start: 6, end: 10, progress: 40 },
        { name: '验收', start: 10, end: 12, progress: 0 },
        { name: '上线', start: 14, end: 14, progress: 0 },
      ]
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        legend: { top: 4, selectedMode: false, data: ['已完成', '剩余'] },
        xAxis: {
          type: 'value',
          min: 1,
          max: 15,
          interval: 2,
          axisLabel: { formatter: '第{value}天', showMaxLabel: false },
        },
        yAxis: { type: 'category', inverse: true, data: tasks.map(task => task.name) },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const { name, start, end, progress } = tasks[point.dataIndex]!
            const span = start === end ? `${start}` : `${start}–${end}`
            return `${name} · 第${span}天 · 已完成 ${progress}%`
          },
        },
        series: [
          {
            type: 'bar',
            stack: 'schedule',
            silent: true,
            itemStyle: { color: 'transparent' },
            emphasis: { disabled: true },
            data: tasks.map(task => task.start),
          },
          {
            name: '已完成',
            type: 'bar',
            stack: 'schedule',
            barWidth: 18,
            itemStyle: { color: '#5374d5' },
            data: tasks.map(task => (task.end - task.start + 1) * task.progress / 100),
          },
          {
            name: '剩余',
            type: 'bar',
            stack: 'schedule',
            itemStyle: { color: '#b7c7ef' },
            data: tasks.map(task => (task.end - task.start + 1) * (100 - task.progress) / 100),
          },
        ],
      })
    },
  },
  {
    id: 'activity-rings',
    name: '多环进度',
    title: '今日运动 · 轻触圆环查看目标',
    create: () => {
      const goals = [
        { name: '步数', value: 7800, target: 10000, unit: '步', color: '#5374d5' },
        { name: '锻炼', value: 30, target: 30, unit: '分钟', color: '#249879' },
        { name: '站立', value: 12, target: 10, unit: '小时', color: '#c56838' },
      ]
      const labels = goals.map(goal => `${goal.name} ${Math.round(goal.value / goal.target * 100)}%`)
      return defineEChartsOptions({
        legend: {
          orient: 'vertical',
          right: '3%',
          top: 'middle',
          itemWidth: 12,
          itemGap: 20,
          selectedMode: false,
          data: labels,
        },
        tooltip: {
          trigger: 'item',
          renderMode: 'richText',
          confine: true,
          position: { right: 0, top: 0 },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (point?.seriesIndex == null) {
              return ''
            }
            const goal = goals[point.seriesIndex]!
            return `${goal.name}\n${goal.value} / ${goal.target} ${goal.unit}`
          },
        },
        series: goals.map((goal, i) => ({
          type: 'pie' as const,
          center: ['33%', '50%'],
          radius: [`${65 - i * 20}%`, `${80 - i * 20}%`],
          label: { show: false },
          emphasis: { scale: false },
          data: [
            { name: labels[i]!, value: Math.min(goal.value, goal.target), itemStyle: { color: goal.color } },
            { value: Math.max(0, goal.target - goal.value), itemStyle: { color: '#a0aec033' } },
          ],
        })),
      })
    },
  },
  {
    id: 'nested-pie',
    name: '嵌套饼图',
    title: '订单来源 · 内层渠道，外层明细',
    create: () => {
      const orderChannels = [
        {
          name: '线上',
          color: '#3656b5',
          orders: [
            { name: '小程序', value: 84, itemStyle: { color: '#5374d5' } },
            { name: '商城', value: 36, itemStyle: { color: '#91a9eb' } },
          ],
        },
        {
          name: '线下',
          color: '#16755e',
          orders: [
            { name: '门店', value: 56, itemStyle: { color: '#249879' } },
            { name: '展会', value: 24, itemStyle: { color: '#7ac9b1' } },
          ],
        },
      ]
      return defineEChartsOptions({
        tooltip: {
          trigger: 'item',
          renderMode: 'richText',
          confine: true,
          position: { left: 0, top: 0 },
          formatter: '{b} · {c} 单\n占全部 {d}%',
        },
        series: [
          {
            type: 'pie',
            radius: '40%',
            label: { position: 'inside', color: '#fff' },
            data: orderChannels.map(channel => ({
              name: channel.name,
              value: channel.orders.reduce((sum, order) => sum + order.value, 0),
              itemStyle: { color: channel.color },
            })),
          },
          {
            type: 'pie',
            radius: ['44%', '73%'],
            labelLine: { length: 10, length2: 8 },
            data: orderChannels.flatMap(channel => channel.orders),
          },
        ],
      })
    },
  },
  {
    id: 'likert',
    name: '发散堆叠',
    title: '服务问卷 · 四级满意度',
    create: () => {
      // 负值从零向左堆叠，先放靠近中线的「不满」。
      const ratings = [
        { name: '不满', color: '#edaa78', values: [-16, -35, -12, -36, -38] },
        { name: '很不满', color: '#b84e31', values: [-8, -22, 0, -14, -32] },
        { name: '满意', color: '#76b9be', values: [44, 28, 50, 32, 22] },
        { name: '很满意', color: '#196e83', values: [32, 15, 38, 18, 8] },
      ]
      return defineEChartsOptions({
        grid: { ...grid, top: 46, right: 28 },
        legend: { top: 4, itemWidth: 12, selectedMode: false, data: ['很不满', '不满', '满意', '很满意'] },
        xAxis: {
          type: 'value',
          min: -100,
          max: 100,
          interval: 50,
          axisLabel: { formatter: value => `${Math.abs(value)}%` },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          axisLine: { onZero: false },
          data: ['选购', '配送', '支付', '客服', '退换'],
        },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          valueFormatter: value => `${Math.abs(Number(value))}%`,
        },
        series: ratings.map(rating => ({
          type: 'bar' as const,
          name: rating.name,
          stack: 'survey',
          barMaxWidth: 22,
          itemStyle: { color: rating.color },
          data: rating.values,
        })),
      })
    },
  },
  {
    id: 'error-bar',
    name: '误差棒',
    title: '配送耗时 · 均值与最短、最长时间',
    create: () => {
      const samples = [
        [18, 22, 26, 30],
        [20, 21, 22, 37],
        [25, 25, 25, 25],
        [22, 30, 31, 33],
        [16, 20, 23, 25],
      ]
      const ranges = samples.map((values, i) => {
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length
        return [i, mean, Math.min(...values), Math.max(...values)]
      })
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        xAxis: { type: 'category', data: stores },
        yAxis: { type: 'value', min: 10, max: 40, axisLabel: { formatter: '{value}分' } },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [, mean, low, high] = ranges[point.dataIndex]!
            return `${point.name} · 平均 ${mean} 分钟 · ${low === high ? '耗时相同' : `范围 ${low}–${high} 分钟`}`
          },
        },
        series: [{
          type: 'custom',
          encode: { x: 0, y: [1, 2, 3] },
          data: ranges,
          renderItem: (_, api) => {
            const category = api.value(0)
            const [x, mean] = api.coord([category, api.value(1)])
            const [, low] = api.coord([category, api.value(2)])
            const [, high] = api.coord([category, api.value(3)])
            const dot = { type: 'circle' as const, shape: { cx: x, cy: mean, r: 6 }, style: { fill: '#5374d5' } }
            if (low === high) {
              return dot
            }
            const style = { stroke: '#7486b2', lineWidth: 2 }
            return {
              type: 'group',
              children: [
                { type: 'line', shape: { x1: x, y1: low, x2: x, y2: high }, style },
                { type: 'line', shape: { x1: x! - 9, y1: low, x2: x! + 9, y2: low }, style },
                { type: 'line', shape: { x1: x! - 9, y1: high, x2: x! + 9, y2: high }, style },
                dot,
              ],
            }
          },
        }],
      })
    },
  },
  {
    id: 'histogram',
    name: '直方图',
    title: '等候时长分布 · 分钟',
    create: () => {
      const width = 10
      const counts = Array.from<number>({ length: Math.floor(Math.max(...waitMinutes) / width) + 1 }).fill(0)
      for (const minute of waitMinutes) {
        const bin = Math.floor(minute / width)
        counts[bin] = counts[bin]! + 1
      }
      const labels = counts.map((_, i) => `${i * width}–${(i + 1) * width - 1}`)
      return defineEChartsOptions({
        grid: { ...grid, top: 44 },
        xAxis: { type: 'category', data: labels, axisLabel: { interval: 0, fontSize: 10 } },
        yAxis: { type: 'value', minInterval: 1, axisLabel: { formatter: '{value}人' } },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const count = counts[point.dataIndex]!
            return `${point.name} 分钟 · ${count} 人 · 占比 ${(count / waitMinutes.length * 100).toFixed(1)}%`
          },
        },
        series: [{
          type: 'bar',
          barWidth: '100%',
          data: counts,
          label: { show: true, position: 'top' },
        }],
      })
    },
  },
  {
    id: 'ecdf',
    name: '累计分布',
    title: '等候时长 · 累计人数占比',
    create: () => {
      let count = 0
      // 样本已升序排列，同一分钟的所有记录合并成一个台阶。
      const data = Array.from({ length: 61 }, (_, minute) => {
        while (count < waitMinutes.length && waitMinutes[count]! <= minute) {
          count++
        }
        return [minute, count / waitMinutes.length * 100, count]
      })
      return defineEChartsOptions({
        grid: { ...grid, top: 44, left: 48 },
        xAxis: { type: 'value', min: 0, max: 60, interval: 10 },
        yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },
        tooltip: {
          trigger: 'axis',
          axisPointer: { snap: true },
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [minute, percent, people] = data[point.dataIndex]!
            return `≤ ${minute} 分钟 · ${people} 人 · ${percent!.toFixed(1)}%`
          },
        },
        series: [{
          type: 'line',
          step: 'end',
          showSymbol: false,
          encode: { x: 0, y: 1 },
          data,
        }],
      })
    },
  },
  {
    id: 'lorenz',
    name: '洛伦兹曲线',
    title: '门店订单集中度 · 按单量从低到高',
    create: () => {
      const orders = [40, 6, 16, 30, 0, 50, 20, 4, 24, 10].sort((a, b) => a - b)
      const total = orders.reduce((sum, value) => sum + value, 0)
      let cumulative = 0
      const data: [number, number][] = [[0, 0]]
      for (const [i, count] of orders.entries()) {
        cumulative += count
        data.push([(i + 1) / orders.length * 100, cumulative / total * 100])
      }
      return defineEChartsOptions({
        grid: { ...grid, top: 48, left: 48, right: 28 },
        legend: { top: 4, selectedMode: false },
        xAxis: { type: 'value', min: 0, max: 100, interval: 20, axisLabel: { formatter: '{value}%' } },
        yAxis: { type: 'value', min: 0, max: 100, interval: 20, axisLabel: { formatter: '{value}%' } },
        tooltip: {
          trigger: 'axis',
          axisPointer: { snap: true },
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [storeShare, orderShare] = data[point.dataIndex]!
            return `门店累计 ${storeShare}% · 订单累计 ${orderShare.toFixed(1)}%`
          },
        },
        series: [
          {
            name: '均分线',
            type: 'line',
            lineStyle: { type: 'dashed', color: '#8792a8' },
            showSymbol: false,
            data: data.map(([percent]) => [percent, percent]),
          },
          { name: '订单占比', type: 'line', itemStyle: { color: '#5374d5' }, data },
        ],
      })
    },
  },
  {
    id: 'control-chart',
    name: '过程控制图',
    title: '灌装量 · 红色菱形表示越界',
    create: () => {
      const mean = 500
      const sigma = 2
      const upper = mean + 3 * sigma
      const lower = mean - 3 * sigma
      const volumes = [500, 502, 506, 508, 501, 498, 494, 492, 499, 503, 501, 500]
      const data = volumes.map((value) => {
        const status = value > upper ? '高于上限' : value < lower ? '低于下限' : '界内'
        return status === '界内'
          ? { value, status }
          : { value, status, symbol: 'diamond', symbolSize: 14, itemStyle: { color: '#c34538' } }
      })
      return defineEChartsOptions({
        grid: { ...grid, top: 44, right: 46 },
        xAxis: { type: 'category', data: volumes.map((_, i) => `${i + 1}`) },
        yAxis: { type: 'value', min: 490, max: 510, interval: 5 },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          position: { top: 0, left: 'center' },
          confine: true,
          formatter: (params) => {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const { value, status } = data[point.dataIndex]!
            return `第 ${point.name} 次 · ${value} 毫升 · ${status}`
          },
        },
        series: [{
          type: 'line',
          showAllSymbol: true,
          symbolSize: 7,
          data,
          markLine: {
            silent: true,
            symbol: 'none',
            label: { formatter: '{b}' },
            lineStyle: { color: '#c34538', type: 'dashed' },
            data: [
              { name: '上限', yAxis: upper },
              { name: '均值', yAxis: mean, lineStyle: { color: '#249879', type: 'solid' } },
              { name: '下限', yAxis: lower },
            ],
          },
        }],
      })
    },
  },
  {
    id: 'moving-average',
    sharedLegend: 3,
    name: '移动平均',
    title: '每日订单 · 短期与一周趋势',
    create: () => {
      const orders = [42, 63, 51, 84, 70, 105, 96, 60, 75, 72, 90, 81, 120, 112]
      function average(period: number) {
        let sum = 0
        return orders.map((value, i) => {
          sum += value
          if (i >= period) {
            sum -= orders[i - period]!
          }
          return i + 1 < period ? '-' : sum / period
        })
      }
      return defineEChartsOptions({
        grid: { ...grid, top: 46 },
        legend: { top: 4, itemWidth: 18 },
        xAxis: { type: 'category', data: orders.map((_, i) => `${i + 1}日`) },
        yAxis: { type: 'value' },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          valueFormatter: value => value === '-' ? '样本不足' : `${Number(value).toFixed(1)} 单`,
        },
        series: [
          {
            name: '订单',
            type: 'bar',
            itemStyle: { color: '#9fb9e5' },
            tooltip: { valueFormatter: value => `${value} 单` },
            data: orders,
          },
          { name: '3 日均线', type: 'line', itemStyle: { color: '#c56838' }, data: average(3) },
          { name: '7 日均线', type: 'line', itemStyle: { color: '#16755e' }, data: average(7) },
        ],
      })
    },
  },
  {
    id: 'bollinger',
    sharedLegend: 4,
    name: '布林带',
    title: '模拟收盘价 · 5 日布林带',
    create: () => {
      const prices = [100, 102, 98, 101, 99, 104, 107, 103, 105, 105, 105, 105, 105, 109, 108]
      const period = 5
      let sum = 0
      let squares = 0
      const bands = prices.map((price, i) => {
        sum += price
        squares += price * price
        if (i >= period) {
          const previous = prices[i - period]!
          sum -= previous
          squares -= previous * previous
        }
        if (i + 1 < period) {
          return null
        }
        const mean = sum / period
        const spread = 2 * Math.sqrt(Math.max(0, squares / period - mean * mean))
        return { upper: mean + spread, mean, lower: mean - spread }
      })
      return defineEChartsOptions({
        grid: { ...grid, top: 46 },
        legend: { top: 4, itemWidth: 16, itemGap: 8 },
        xAxis: { type: 'category', data: prices.map((_, i) => `${i + 1}日`) },
        yAxis: { type: 'value', scale: true },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          valueFormatter: value => value === '-' ? '样本不足' : Number(value).toFixed(2),
        },
        color: ['#5374d5', '#bd5938', '#8864b8', '#16755e'],
        series: [
          { name: '收盘', type: 'line', data: prices },
          { name: '上轨', type: 'line', showSymbol: false, lineStyle: { type: 'dashed' }, data: bands.map(band => band?.upper ?? '-') },
          { name: '中轨', type: 'line', showSymbol: false, data: bands.map(band => band?.mean ?? '-') },
          { name: '下轨', type: 'line', showSymbol: false, lineStyle: { type: 'dashed' }, data: bands.map(band => band?.lower ?? '-') },
        ],
      })
    },
  },
  {
    id: 'price-volume',
    name: '量价联动',
    title: '量价联动 · 拖动滑块选日期',
    disableScroll: true,
    create: () => {
      const quotes: [number, number, number, number, number][] = [
        [20, 26, 18, 28, 120],
        [26, 23, 20, 30, 85],
        [23, 27, 21, 29, 140],
        [27, 27, 24, 31, 60],
        [27, 33, 26, 36, 180],
        [33, 31, 28, 34, 110],
        [31, 36, 29, 39, 160],
      ]
      const up = '#c34538'
      const down = '#16846c'
      const flat = '#78849c'
      return defineEChartsOptions({
        axisPointer: { link: [{ xAxisIndex: 'all' }] },
        tooltip: {
          trigger: 'axis',
          renderMode: 'richText',
          confine: true,
          position: { top: 0, left: 'center' },
          formatter(params) {
            const point = Array.isArray(params) ? params[0] : params
            if (!point) {
              return ''
            }
            const [open, close, low, high, volume] = quotes[point.dataIndex]!
            return `${point.name} · 开${open} 收${close} 低${low} 高${high} · ${volume}手`
          },
        },
        grid: [
          { ...grid, top: '18%', bottom: '51%' },
          { ...grid, top: '56%', bottom: 68 },
        ],
        dataZoom: {
          type: 'slider',
          xAxisIndex: [0, 1],
          minValueSpan: 2,
          bottom: 6,
          height: 28,
          realtime: false,
          showDetail: false,
          showDataShadow: false,
        },
        xAxis: [
          { type: 'category', data: days, axisLabel: { show: false } },
          { type: 'category', gridIndex: 1, data: days },
        ],
        yAxis: [
          { type: 'value', scale: true, splitNumber: 3 },
          { type: 'value', gridIndex: 1, max: 200, interval: 100 },
        ],
        series: [
          {
            type: 'candlestick',
            itemStyle: { color: up, color0: down, borderColor: up, borderColor0: down, borderColorDoji: flat },
            data: quotes.map(([open, close, low, high]) => [open, close, low, high]),
          },
          {
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 1,
            data: quotes.map(([open, close, , , volume]) => ({
              value: volume,
              itemStyle: { color: close === open ? flat : close > open ? up : down },
            })),
          },
        ],
      })
    },
  },
]

export const chartNames = examples.map(example => example.name)

export function resolveChartIndex(id?: string) {
  return id ? Math.max(0, examples.findIndex(example => example.id === id)) : 0
}

export function getExample(index: number) {
  return examples[index]!
}
