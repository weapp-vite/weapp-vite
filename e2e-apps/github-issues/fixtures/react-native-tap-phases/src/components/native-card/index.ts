Component({
  methods: {
    emitDirect() {
      this.triggerEvent('tap', { scenario: 'direct' })
    },
  },
})
