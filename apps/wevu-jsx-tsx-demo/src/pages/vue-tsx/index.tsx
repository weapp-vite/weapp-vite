import { defineComponent, ref } from 'vue'
import { definePageJson } from 'weapp-vite'

function SlotList(_props: object, { slots }: { slots: { default: () => string[] } }) {
  return (
    <scroll-view id="vue-tsx-scroll" scroll-y>
      {slots.default().map((label, index) => <text id={`vue-tsx-slot-${index}`} key={index}>{label}</text>)}
    </scroll-view>
  )
}

function AmountButton(props: { field: string }, { emit }: { emit: (event: string, value: string) => void }) {
  return <button id="vue-tsx-set" onTap={() => emit(`update:${props.field}`, ' 007 ')}>设置金额</button>
}

const DrinkCounter = defineComponent({
  name: 'DrinkCounter',
  props: {
    drink: { type: String, required: true },
    position: { type: Number, required: true },
  },
  emits: ['add'],
  setup(props, { emit, slots }) {
    const quantity = ref(0)
    function add() {
      quantity.value += 1
      emit('add', props.drink)
    }
    return () => (
      <button id={`vue-tsx-${props.drink}`} onTap={add}>
        {slots.default?.({ position: props.position, quantity: quantity.value })}
      </button>
    )
  },
})

const breakfast = ['tea', 'coffee', 'juice']
const lunch = ['coffee', 'milk', 'tea']

function DrinkMenu(props: { isLunch: boolean, onOrder: (order: string) => void }) {
  const label = props.isLunch ? 'Lunch' : 'Breakfast'
  const drinks = props.isLunch ? lunch : breakfast
  return (
    <>
      {drinks.map((drink, index) => (
        <DrinkCounter key={drink} drink={drink} position={index + 1} onAdd={(item: string) => props.onOrder(`${label}: ${item}`)}>
          {{ default: ({ position, quantity }: { position: number, quantity: number }) => `${label} ${position}. ${drink} × ${quantity}` }}
        </DrinkCounter>
      ))}
    </>
  )
}

definePageJson({
  navigationBarTitleText: 'Vue 风格 TSX 页面',
})

export default defineComponent({
  data() {
    return {
      enabled: true,
      amount: 0,
      field: 'amount',
      action: 'ready',
      isLunch: false,
      lastOrder: '',
    }
  },
  methods: {
    toggleEnabled() {
      this.enabled = !this.enabled
    },
    switchMenu() {
      this.isLunch = !this.isLunch
    },
    recordOrder(order: string) {
      this.lastOrder = order
    },
    runE2E() {
      const initial = this.enabled
      this.toggleEnabled()
      return {
        initial,
        next: this.enabled,
      }
    },
    backHome() {
      wx.redirectTo({ url: '/pages/jsx-basic/index' })
    },
  },
  render() {
    return (
      <view class="page">
        <view class="title">Vue 风格 TSX（from vue）</view>
        <view class="desc">defineComponent 从 vue 导入，依旧可走 weapp-vite JSX 编译链。</view>
        <view id="vue-tsx-state" class={this.enabled ? 'card card-on' : 'card card-off'}>
          {this.enabled
            ? <text>当前状态：已启用 ✅</text>
            : <text>当前状态：未启用 ⛔️</text>}
        </view>
        <button id="vue-tsx-toggle" class="btn" onTap={this.toggleEnabled}>切换状态</button>
        <SlotList>{{ default: () => ['first', 'second'] }}</SlotList>
        <input
          id="vue-tsx-amount"
          placeholder="输入数字"
          v-model_trim_number={this.amount}
          onInput={() => { this.action = 'input' }}
          onConfirm={() => { this.action = 'confirm' }}
        />
        <view onTapCapture={() => { this.action = 'captured' }}>
          <AmountButton field={this.field} v-model={[this.amount, this.field, ['trim', 'number']]} />
        </view>
        <text id="vue-tsx-model">{this.amount}</text>
        <text id="vue-tsx-action">{this.action}</text>
        <button id="vue-tsx-switch-menu" class="btn" onTap={this.switchMenu}>切换早餐 / 午餐菜单</button>
        <DrinkMenu isLunch={this.isLunch} onOrder={this.recordOrder} />
        <text id="vue-tsx-order">{this.lastOrder}</text>
        <button class="btn" onTap={this.backHome}>回到 JSX 首页</button>
      </view>
    )
  },
})
