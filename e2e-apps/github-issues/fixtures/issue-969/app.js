App({
  globalData: { loads: [], events: [], launchCalls: 0, redirectIssued: false },
  onLaunch() {
    this.globalData.launchCalls++
    this.globalData.events.push('app:launch:start')
    this.globalData.events.push('app:launch:end')
  },
  onShow() { this.globalData.events.push('app:show') },
})
