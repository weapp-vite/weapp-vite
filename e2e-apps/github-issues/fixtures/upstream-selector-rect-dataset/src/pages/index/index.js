function metadata({ id, dataset }) {
  return { id, dataset: dataset && { itemId: dataset.itemId, position: dataset.position } }
}

Page({
  data: {
    rows: [
      { id: 'first', itemId: 'alpha', position: 0 },
      { id: 'second', itemId: 'beta', position: 2 },
    ],
    summary: '',
  },
  measure() {
    const query = wx.createSelectorQuery()
    query.selectAll('.probe').boundingClientRect()
    query.select('.probe').boundingClientRect()
    query.select('.missing').boundingClientRect()
    query.selectAll('.missing').boundingClientRect()
    query.exec(([rows, first, missing, missingAll]) => {
      this.setData({ summary: JSON.stringify({ all: rows.map(metadata), first: metadata(first), missing, missingAll }) })
    })
  },
  updateRows() {
    this.setData({
      rows: [
        { id: 'second', itemId: 'beta-updated', position: 3 },
        { id: 'first', itemId: 'alpha', position: 1 },
      ],
      summary: '',
    })
  },
})
