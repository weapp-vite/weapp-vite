import type { DomCheckpoint } from '../../utils/domAcceptance/types'

export const JSX_OPTION_CHECKPOINTS: DomCheckpoint[] = [
  { id: 'jsx:initial', route: '/pages/jsx-basic/index', action: '检查 JSX 初始计数', nodes: [
    { selector: '#jsx-count', text: '当前计数： 0' },
    { selector: '#jsx-increase', text: '计数 +1' },
  ] },
  { id: 'jsx:incremented', route: '/pages/jsx-basic/index', action: '递增后检查 JSX 计数', nodes: [{ selector: '#jsx-count', text: '当前计数： 1' }] },
  { id: 'vue-tsx:initial', route: '/pages/vue-tsx/index', action: '检查 Vue TSX 开关初始状态', nodes: [
    { selector: '#vue-tsx-state.card-on', text: '当前状态：已启用 ✅' },
    { selector: '#vue-tsx-toggle', text: '切换状态' },
    { selector: 'scroll-view#vue-tsx-scroll', count: 1 },
    { selector: '#vue-tsx-slot-0', text: 'first' },
    { selector: '#vue-tsx-slot-1', text: 'second' },
    { selector: '#vue-tsx-action', text: 'ready' },
  ] },
  { id: 'vue-tsx:input', route: '/pages/vue-tsx/index', action: '检查输入修饰符与原生 input 监听器同时生效', nodes: [
    { selector: '#vue-tsx-model', text: '42' },
    { selector: '#vue-tsx-action', text: 'input' },
  ] },
  { id: 'vue-tsx:confirm', route: '/pages/vue-tsx/index', action: '确认同一输入框的 confirm 事件独立分派', nodes: [
    { selector: '#vue-tsx-model', text: '42' },
    { selector: '#vue-tsx-action', text: 'confirm' },
  ] },
  { id: 'vue-tsx:dynamic-model', route: '/pages/vue-tsx/index', action: '点击函数组件更新动态参数绑定的金额', nodes: [
    { selector: '#vue-tsx-model', text: '7' },
    { selector: '#vue-tsx-action', text: 'captured' },
  ] },
  { id: 'vue-tsx:disabled', route: '/pages/vue-tsx/index', action: '切换后检查禁用状态与样式 class', nodes: [
    { selector: '#vue-tsx-state.card-off', text: '当前状态：未启用 ⛔️' },
    { selector: '#vue-tsx-state.card-on', count: 0 },
  ] },
]

export const JSX_ISLAND_CHECKPOINTS: DomCheckpoint[] = [
  { id: 'island:initial', route: '/pages/tsx-basic/index', action: '检查动态岛和列表初始内容', nodes: [
    { selector: '#tsx-island-button', text: 'dynamic island: 0' },
    { selector: '.row', count: 3 },
    { selector: '#tsx-model-result', text: 'initial' },
    { selector: '#tsx-card-event', text: 'card event:' },
  ] },
  { id: 'island:incremented', route: '/pages/tsx-basic/index', action: '派发动态岛事件后检查计数', nodes: [
    { selector: '#tsx-island-button', text: 'dynamic island: 1' },
    { selector: '#tsx-card-event', text: 'card event:' },
  ] },
  { id: 'island:component-event', route: '/pages/tsx-basic/index', action: '组件事件后检查父页面呈现结果和保留计数', nodes: [
    { selector: '#tsx-island-button', text: 'dynamic island: 1' },
    { selector: '#tsx-card-event', text: 'card event:  info-card-change' },
  ] },
  { id: 'island:slot-tapped', route: '/pages/tsx-basic/index', action: '点击动态组件按钮，检查作用域插槽收到更新后的计数', nodes: [
    { selector: '#tsx-island-button', text: 'dynamic island: 2' },
  ] },
  { id: 'island:named-model', route: '/pages/tsx-basic/index', action: '检查具名模型从独立组件写回并同步子节点', nodes: [
    { selector: '#tsx-model-result', text: 'updated' },
    { selector: '.card-title', scope: ['#tsx-editable-card'], text: 'updated' },
  ] },
]

export const JSX_SETUP_CHECKPOINTS: DomCheckpoint[] = [
  { id: 'setup:initial', route: '/pages/setup-render/index', action: '检查 setup render 初始闭包计数', nodes: [{ selector: '#setup-render-count', text: 'setup count: 2' }] },
  { id: 'setup:incremented', route: '/pages/setup-render/index', action: '更新后检查 setup render 闭包计数', nodes: [{ selector: '#setup-render-count', text: 'setup count: 3' }] },
  { id: 'sfc-jsx:initial', route: '/pages/sfc-script-jsx/index', action: '检查 SFC JSX 初始计数', nodes: [{ selector: '#sfc-jsx-count', text: 'sfc jsx count: 4' }] },
  { id: 'sfc-jsx:incremented', route: '/pages/sfc-script-jsx/index', action: '检查 SFC JSX 更新后计数', nodes: [{ selector: '#sfc-jsx-count', text: 'sfc jsx count: 5' }] },
  { id: 'sfc-setup:initial', route: '/pages/sfc-script-setup-tsx/index', action: '检查 SFC setup TSX 初始标签与独立 TSX 子组件', nodes: [
    { selector: '#sfc-setup-tsx-label', text: 'setup-tsx-ready' },
    { selector: '#functional-label', scope: ['#functional-card'], text: 'setup-tsx-ready' },
  ] },
  { id: 'sfc-setup:updated', route: '/pages/sfc-script-setup-tsx/index', action: '派发内联事件后检查子组件的属性更新', nodes: [
    { selector: '#sfc-setup-tsx-label', text: 'setup-tsx-updated' },
    { selector: '#functional-label', scope: ['#functional-card'], text: 'setup-tsx-updated' },
  ] },
]
