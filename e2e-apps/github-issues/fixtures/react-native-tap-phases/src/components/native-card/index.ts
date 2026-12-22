Component({
  methods: {
    emitCaptureOnlyTap() {
      this.triggerEvent('tap', { scenario: 'capture-only' }, { bubbles: false, capturePhase: true, composed: true })
    },
    emitDirect() {
      this.triggerEvent('tap', { scenario: 'direct' })
    },
  },
})
