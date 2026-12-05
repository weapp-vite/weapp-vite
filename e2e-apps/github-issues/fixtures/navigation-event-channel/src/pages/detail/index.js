Page({
  data: { level: '', message: 'waiting', reply: 'none' },
  onLoad({ level }) {
    this.setData({ level })
    if (typeof this.getOpenerEventChannel !== 'function') {
      this.setData({ message: 'missing opener' })
      return
    }
    const opener = this.getOpenerEventChannel()
    opener.once('message', value => this.setData({ message: value }))
  },
  openNext() {
    wx.navigateTo({
      url: '/pages/detail/index?level=two',
      events: { reply: value => this.setData({ reply: value }) },
      success: ({ eventChannel }) => eventChannel.emit('message', 'B to C'),
    })
  },
  replyAndBack() {
    this.getOpenerEventChannel().emit('reply', this.data.level)
    wx.navigateBack()
  },
})
