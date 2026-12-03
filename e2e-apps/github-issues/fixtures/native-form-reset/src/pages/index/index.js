Page({
  data: { name: '', checked: true, resetEvents: 0, resetTaps: 0, submits: 0, result: 'waiting' },
  edit(e) { this.setData({ name: e.detail.value }) },
  clear() { this.setData({ checked: false }) },
  tapReset() { this.setData({ resetTaps: this.data.resetTaps + 1 }) },
  reset() { this.setData({ name: '', checked: false, resetEvents: this.data.resetEvents + 1 }) },
  submit({ detail }) {
    const { name, wrapped, choices } = detail.value
    this.setData({ submits: this.data.submits + 1, result: `${name}|${wrapped}|${choices.join(',')}` })
  },
})
