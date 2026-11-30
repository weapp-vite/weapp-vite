import type { A2uiSessionListeners } from '@wevu/a2ui'
import { createA2uiSession } from '@wevu/a2ui'
import { catalog } from './catalog'

export function createFixtureSession(listeners: A2uiSessionListeners) {
  return createA2uiSession({ catalog, ...listeners })
}
