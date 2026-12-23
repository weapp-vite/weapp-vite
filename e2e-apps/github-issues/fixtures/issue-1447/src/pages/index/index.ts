Page({
  data: {
    columns: [['A', 'B'], ['Beta', 'Beta 2']],
    picked: [1, 0],
  },
  columnChange({ detail }: WechatMiniprogram.CustomEvent<{ column: number, value: number }>) {
    if (detail.column === 0) {
      this.setData({
        columns: [['A', 'B'], detail.value === 0 ? ['Alpha', 'Alpha 2'] : ['Beta', 'Beta 2']],
        // lit-html 页面框架会把同一 value 数组写回组件，这也是 issue 补充中的复现边界。
        picked: this.data.picked,
      })
    }
  },
  confirm({ detail }: WechatMiniprogram.CustomEvent<{ value: number[] }>) {
    this.setData({
      result: `[${detail.value.join(',')}]`,
    })
  },
})
