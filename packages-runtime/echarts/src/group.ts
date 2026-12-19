import { connect, disconnect } from 'echarts/core'
import { getCurrentScope, onScopeDispose } from 'wevu'

/** 在当前 Wevu 作用域中创建独立联动组，成员可以按需挂载或释放。 */
export function useEChartsGroup(): string {
  if (!getCurrentScope()) {
    throw new Error('useEChartsGroup() 必须在 setup 或活动的作用域中调用')
  }
  const group = connect([])
  onScopeDispose(() => disconnect(group))
  return group
}
