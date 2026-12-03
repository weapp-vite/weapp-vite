Page({
  data: { pageResult: 'waiting', panelResult: 'waiting', deepResult: 'waiting' },
  query() {
    const collect = key => nodes => this.setData({ [key]: nodes.map(node => node.id).join(',') || '(none)' })
    const page = wx.createSelectorQuery()
    page.selectAll('.probe').fields({ id: true }, collect('pageResult'))
    page.exec()
    wx.createSelectorQuery().in(this.selectComponent('#panel')).selectAll('.probe').fields({ id: true }, collect('panelResult')).exec()
    try {
      wx.createSelectorQuery().selectAll('#panel >>> .probe').fields({ id: true }, collect('deepResult')).exec()
    }
    catch (error) {
      this.setData({ deepResult: `Error: ${error.message}` })
    }
  },
})
