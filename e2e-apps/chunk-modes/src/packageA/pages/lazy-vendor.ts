/* eslint-disable no-console */

declare const __WEAPP_CHUNK_SCENARIO__: string

Page({
  data: {
    route: 'packageA/pages/lazy-vendor',
    scenarioId: __WEAPP_CHUNK_SCENARIO__,
    title: 'chunk modes lazy vendor',
    tokens: [],
  },
  onLoad() {
    void import('../helper').then(({ issue1501LazyValue }) => {
      this.setData({ tokens: [issue1501LazyValue] })
    }).catch((error) => {
      console.error('issue-1501 lazy vendor failed', error)
      this.setData({ tokens: ['__LAZY_VENDOR_ERROR__'] })
    })
  },
  _runE2E() {
    return {
      ok: this.data.tokens.length === 1 && this.data.tokens[0] === 'vendor:__VENDOR_MARKER__',
      route: this.data.route,
      scenarioId: this.data.scenarioId,
      tokens: this.data.tokens,
    }
  },
})
