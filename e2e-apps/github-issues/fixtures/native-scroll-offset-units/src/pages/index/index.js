Page({
  data: { left: 20, top: 10, offset: 'waiting', eventX: 0, eventY: 0 },
  pixels() { this.setData({ left: '100px', top: '60px' }) },
  responsive() {
    const { windowWidth } = wx.getWindowInfo()
    this.setData({ left: `${15000 / windowWidth}rpx`, top: `${7500 / windowWidth}rpx` })
  },
  measure() {
    const query = wx.createSelectorQuery()
    query.select('#horizontal').scrollOffset()
    query.select('#vertical').scrollOffset()
    query.exec(([horizontal, vertical]) => {
      this.setData({ offset: `${Math.round(horizontal.scrollLeft)},${Math.round(vertical.scrollTop)}` })
    })
  },
  horizontal({ detail }) {
    this.setData({ eventX: Math.round(detail.scrollLeft) })
  },
  vertical({ detail }) {
    this.setData({ eventY: Math.round(detail.scrollTop) })
  },
})
