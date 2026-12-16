export async function loadEngine() {
  const { canvasEngine } = await import('../echarts/lazy')
  return canvasEngine
}
