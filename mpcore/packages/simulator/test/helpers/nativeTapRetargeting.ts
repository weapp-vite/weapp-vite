export const nativeTapRetargetingFiles: Array<[string, string]> = [
  ['project.config.json', '{"miniprogramRoot":"."}'],
  ['app.json', '{"pages":["pages/index/index"]}'],
  ['app.js', `App({
    globalData: { taps: [] },
    record(scope, event) {
      const node = target => [target.id, target.dataset.id ?? null]
      this.globalData.taps.push({
        scope, target: node(event.target), current: node(event.currentTarget), owner: event.mark?.reactTapOwner ?? null,
      })
    },
  })`],
  ['pages/index/index.json', '{"usingComponents":{"tap-panel":"/components/panel"}}'],
  ['pages/index/index.js', `Page({
    onPageTap(event) { getApp().record('page', event) },
    takeTaps() { return getApp().globalData.taps.splice(0) },
  })`],
  ['pages/index/index.wxml', `
    <view id="page-root" data-id="s0" mark:reactTapOwner="page-root" bind:tap="onPageTap">
      <tap-panel id="panel-host" data-id="s1" mark:reactTapOwner="panel-host" bind:tap="onPageTap">
        <button id="projected" data-id="s3" mark:reactTapOwner="projected">Projected button</button>
      </tap-panel>
    </view>
  `],
  ['components/panel.json', '{"component":true,"usingComponents":{"tap-leaf":"/components/leaf"}}'],
  ['components/panel.js', `Component({ methods: { onPanelTap(event) { getApp().record('panel', event) } } })`],
  ['components/panel.wxml', `
    <view id="panel-root" data-id="s0" mark:reactTapOwner="panel-root" bind:tap="onPanelTap">
      <button id="untagged">Untagged button</button>
      <tap-leaf id="leaf-host" data-id="s1" mark:reactTapOwner="leaf-host" bind:tap="onPanelTap"/>
      <slot data-id="s4" mark:reactTapOwner="slot"/>
    </view>
  `],
  ['components/leaf.json', '{"component":true}'],
  ['components/leaf.js', `Component({ methods: { onLeafTap(event) { getApp().record('leaf', event) } } })`],
  ['components/leaf.wxml', `
    <view id="leaf-root" data-id="s0" mark:reactTapOwner="leaf-root" bind:tap="onLeafTap">
      <button id="tagged" data-id="s2" mark:reactTapOwner="tagged" bind:tap="onLeafTap">Tagged button</button>
    </view>
  `],
]

// 每个节点用 [id, dataset.id] 标识；不同模板故意重复使用 s0 和 s1。
export const nativeTapRetargetingCases = [
  {
    label: 'Untagged button',
    path: ['#panel-host', '#untagged'],
    trace: [
      { scope: 'panel', target: ['untagged', null], current: ['panel-root', 's0'], owner: 'panel-root' },
      { scope: 'page', target: ['panel-host', 's1'], current: ['panel-host', 's1'], owner: 'panel-host' },
      { scope: 'page', target: ['panel-host', 's1'], current: ['page-root', 's0'], owner: 'panel-host' },
    ],
  },
  {
    label: 'Tagged button',
    path: ['#panel-host', '#leaf-host', '#tagged'],
    trace: [
      { scope: 'leaf', target: ['tagged', 's2'], current: ['tagged', 's2'], owner: 'tagged' },
      { scope: 'leaf', target: ['tagged', 's2'], current: ['leaf-root', 's0'], owner: 'tagged' },
      { scope: 'panel', target: ['leaf-host', 's1'], current: ['leaf-host', 's1'], owner: 'leaf-host' },
      { scope: 'panel', target: ['leaf-host', 's1'], current: ['panel-root', 's0'], owner: 'leaf-host' },
      { scope: 'page', target: ['panel-host', 's1'], current: ['panel-host', 's1'], owner: 'panel-host' },
      { scope: 'page', target: ['panel-host', 's1'], current: ['page-root', 's0'], owner: 'panel-host' },
    ],
  },
  {
    label: 'Projected button',
    path: ['#projected'],
    trace: [
      { scope: 'panel', target: ['', 's4'], current: ['panel-root', 's0'], owner: 'slot' },
      { scope: 'page', target: ['projected', 's3'], current: ['panel-host', 's1'], owner: 'projected' },
      { scope: 'page', target: ['projected', 's3'], current: ['page-root', 's0'], owner: 'projected' },
    ],
  },
]
