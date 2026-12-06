Page({
  onLoad() {
    getApp().globalData.loads.push('home')
    getApp().globalData.events.push('home:load')
  },
  onShow() { getApp().globalData.events.push('home:show') },
  onReady() {
    const data = getApp().globalData
    data.events.push('home:ready')
    if (data.redirectIssued) return
    // 等待首个页面提交后再跳转，避免宿主的启动导航覆盖 App.onLaunch 中的请求。
    data.redirectIssued = true
    wx.reLaunch({
      url: '/pages/login/index',
      success: () => data.events.push('redirect:success'),
      complete: () => data.events.push('redirect:complete'),
    })
  },
  onUnload() { getApp().globalData.events.push('home:unload') },
})
