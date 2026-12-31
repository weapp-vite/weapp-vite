const events: string[] = []

/** 记录跨 App 和页面的生命周期顺序，供夹具页面显示。 */
export function recordLifecycle(event: string) {
  events.push(event)
}

export function readLifecycleLog() {
  return events.join(' ')
}
