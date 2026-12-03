export const loopNamedSlotFiles: Array<[string, string]> = [
  ['app.json', JSON.stringify({ pages: ['pages/index'] })],
  ['app.js', 'App({})'],
  ['pages/index.json', JSON.stringify({ usingComponents: { 'slot-list': '/components/list', 'slot-label': '/components/label' } })],
  ['pages/index.js', 'Page({ data: { names: ["b", "a"], open: true } })'],
  ['pages/index.wxml', `<slot-list>
    <block wx:if="{{open}}">
      <slot-label wx:for="{{names}}" wx:for-item="item1" wx:key="*this" slot="{{item1}}" id="label-{{item1}}" value="{{item1}}" />
    </block>
    <slot-label wx:else slot="b" id="alternative" value="alternate" />
  </slot-list>`],
  ['components/list.json', '{"component":true}'],
  ['components/list.js', 'Component({ options: { multipleSlots: true }, data: { names: ["a", "b"] } })'],
  ['components/list.wxml', '<view wx:for="{{names}}" wx:key="*this" data-outlet="{{item}}"><slot name="{{item}}" /></view>'],
  ['components/label.json', '{"component":true}'],
  ['components/label.js', 'Component({ properties: { value: String }, data: { suffix: "" } })'],
  ['components/label.wxml', '<text>{{value}}{{suffix}}</text>'],
]
