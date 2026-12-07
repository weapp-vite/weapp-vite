const wxsProjectFiles: Array<[string, string]> = [
  ['project.config.json', JSON.stringify({ appid: 'wx1234567890abcdef', miniprogramRoot: './' })],
  ['app.json', JSON.stringify({ pages: ['pages/index/index'] })],
  ['app.js', 'App({})'],
]

export const wxsFiles: Array<[string, string]> = [
  ...wxsProjectFiles,
  ['pages/index/index.json', JSON.stringify({ usingComponents: { card: '/components/card' } })],
  ['pages/index/index.js', `Page({ data: { platform: 'weapp', variants: ['primary'], payload: { label: 'original' }, platformTools: 'page-data' } })`],
  ['pages/index/format.wxs', `exports.label = function(value) { return value || 'unknown' }`],
  ['pages/index/platform.wxs', `var format = require('./format.wxs'); module.exports = { label: format.label }`],
  ['pages/index/modifiers.wxs', `
    exports.buttonClass = function(modifiers) {
      var classes = ['van-button'];
      if (modifiers && modifiers.constructor === 'Array') {
        modifiers.forEach(function(mod) { classes.push('van-button--' + mod) });
      }
      return classes.join(' ');
    };
  `],
  ['pages/index/index.wxml', `
    <wxs module="platformTools" src="./platform.wxs" />
    <wxs module="modifiers" src="./modifiers.wxs" />
    <wxs module="pageOnly">module.exports = { label: function() { return 'page-only' } }</wxs>
    <wxs module="inlineTools">
      module.exports = {
        tags: function(array, object) {
          var values = [array, object, '', 0, false, getDate(0), getRegExp('x'), function() {}];
          var names = [];
          for (var i = 0; i < values.length;) {
            var tag = i % 2 ? values[i++]['constructor'] : (values[i++])[('constructor')];
            names.push(typeof tag === 'string' ? tag : 'not-a-type-name');
          }
          return names.join(',');
        },
        show: function(value) { return value.length<20 },
        items: function(value) { return [value, 'second'] },
        mutate: function(value) { value.label = 'wxs-copy'; return value.label },
        host: function() { return typeof wx + ':' + typeof getApp },
        markup: function() { return '<tag></script> value.constructor' }
      }
    </wxs>
    <import src="../../templates/card.wxml" />
    <view id="platform-marker">MP_PLATFORM={{platformTools.label(platform)}}</view>
    <view id="tagged" class="{{modifiers.buttonClass(variants)}}">{{inlineTools.tags(variants, payload)}}</view>
    <view id="inline" wx:if="{{inlineTools.show(platform)}}">{{inlineTools.host()}}</view>
    <view class="loop" wx:for="{{inlineTools.items(platform)}}">{{platformTools.label(item)}}</view>
    <view id="payload">{{inlineTools.mutate(payload)}}</view>
    <view id="literal">{{inlineTools.markup()}}</view>
    <template is="imported" data="{{label:platform}}" />
    <template name="local"><text id="local">{{platformTools.label(label)}}</text></template>
    <template is="local" data="{{label:platform}}" />
    <card label="{{platformTools.label(platform)}}" />
  `],
  ['templates/card.wxml', `
    <wxs module="platformTools" src="./card.wxs" />
    <template name="imported">
      <text id="imported">{{platformTools.label(label)}}</text>
      <text id="import-leak">{{pageOnly.label(label)}}</text>
    </template>
  `],
  ['templates/card.wxs', `module.exports = { label: function(value) { return 'imported:' + value } }`],
  ['components/card.json', JSON.stringify({ component: true })],
  ['components/card.js', 'Component({ properties: { label: String } })'],
  ['components/card.wxml', `
    <wxs module="platformTools">module.exports = { label: function(value) { return 'component:' + value } }</wxs>
    <text id="component">{{platformTools.label(label)}}</text>
    <text id="component-leak">{{pageOnly.label(label)}}</text>
  `],
]

export const computedWxsFiles: Array<[string, string]> = [
  ...wxsProjectFiles,
  ['pages/index/index.js', `Page({ data: { key: 'constructor', values: ['primary'] } })`],
  ['pages/index/index.wxml', `
    <wxs module="computed" src="./computed.wxs" />
    <view id="tag">{{computed.tag(values, key)}}</view>
    <view id="ordinary">{{computed.ordinary()}}</view>
    <view id="nullish">{{computed.nullish(key)}}</view>
  `],
  ['pages/index/computed.wxs', `
    'use strict';
    exports.tag = function(values, key) {
      var alias = values;
      var order = '';
      function receiver() { order += 'r'; return alias }
      function property() { order += 'k'; return key }
      var result = receiver()[property()];
      return [typeof result, typeof result === 'function' ? 'unexpected' : result, order].join(':');
    };
    exports.ordinary = function() {
      var order = '';
      var value = {
        data: 2,
        get method() {
          order += 'g';
          return function(n) { order += 'm'; return this === value ? this.data + n : 'wrong receiver' };
        }
      };
      function receiver() { order += 'r'; return value }
      function arg() { order += 'a'; return 7 }
      var method = { toString: function() { order += 'k'; return 'method' } };
      var key = 'data';
      var alias = value;
      alias[key] += 3;
      var previous = alias[key]++;
      var called = (receiver()[method])(arg());
      var deleted = delete alias[key];
      var present = key in value;
      var symbol = Symbol('data');
      value[symbol] = 11;
      var wrapped = { [Symbol.toPrimitive]: function() { order += 's'; return symbol } };
      var fromSymbol = value[wrapped];
      var missing = 'missing';
      var skipped = value[missing]?.(arg());
      [alias[key]] = [9];
      var assigned = alias[key];
      return [previous, called, deleted, present, assigned, fromSymbol, skipped === undefined, order].join(':');
    };
    exports.nullish = function(key) {
      var order = '';
      function property() { order += 'k'; return key }
      function objectKey() { order += 'o'; return { toString: property } }
      try { return null[objectKey()] }
      catch (error) { return error.name + ':' + order }
    };
  `],
]
