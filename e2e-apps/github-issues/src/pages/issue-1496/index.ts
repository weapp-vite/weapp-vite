definePageMeta({ layout: false })

Page({
  data: { writeCount: 0 },
  noop() {},
  recordPaint() {
    // eslint-disable-next-line no-console -- 复现 Issue #1496 的 AppService 对照日志。
    console.log('appservice-wrote')
    this.setData({ writeCount: this.data.writeCount + 1 })
  },
})
