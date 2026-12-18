import { vendorMarker } from 'fake-pkg'

declare const __WEAPP_CHUNK_SCENARIO__: string

Page({
  data: {
    route: 'packageA/pages/direct-vendor',
    scenarioId: __WEAPP_CHUNK_SCENARIO__,
    title: 'chunk modes direct vendor',
    tokens: [vendorMarker],
  },
  _runE2E() {
    return {
      ok: this.data.tokens.length === 1 && this.data.tokens[0] === '__VENDOR_MARKER__',
      route: this.data.route,
      scenarioId: this.data.scenarioId,
      tokens: this.data.tokens,
    }
  },
})
