Page({
  data: { reply: 'none', sender: 'waiting' },
  open() {
    wx.navigateTo({
      url: '/pages/detail/index?level=one',
      events: {
        reply: value => this.setData({ reply: this.data.reply === 'none' ? value : `${this.data.reply},${value}` }),
      },
      success: (result) => {
        const eventChannel = result?.eventChannel
        this.setData({ sender: eventChannel ? 'connected' : 'missing channel' })
        eventChannel?.emit('message', 'A to B')
      },
    })
  },
})
