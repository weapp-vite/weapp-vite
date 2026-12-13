import type { RuntimeApp } from 'wevu'
import type { EmittedEventMap, MountOptions, WevuTestWrapper } from './types'

const ARRAY_INDEX_PATH_RE = /\[(\d+)\]/gu
const ARRAY_INDEX_SEGMENT_RE = /^\d+$/u

function isArrayIndexSegment(segment: string | undefined) {
  return ARRAY_INDEX_SEGMENT_RE.test(segment ?? '')
}

function setDataPath(target: Record<string, any>, path: string, value: unknown) {
  const segments = path
    .replace(ARRAY_INDEX_PATH_RE, '.$1')
    .split('.')
    .map(segment => segment.trim())
    .filter(Boolean)
  if (segments.length === 0) {
    return
  }

  let current = target
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!
    const key = isArrayIndexSegment(segment) ? Number(segment) : segment
    const existing = current[key]
    if (!existing || typeof existing !== 'object') {
      // 与模拟器宿主一致：下一段是数字下标时补数组，否则补对象。
      current[key] = isArrayIndexSegment(segments[index + 1]) ? [] : {}
    }
    current = current[key]
  }

  const leaf = segments.at(-1)!
  current[isArrayIndexSegment(leaf) ? Number(leaf) : leaf] = value
}

export function applyDataPayload(target: Record<string, any>, payload: Record<string, any>) {
  for (const [path, value] of Object.entries(payload)) {
    setDataPath(target, path, value)
  }
}

export function createEmitted(emissions: EmittedEventMap): WevuTestWrapper['emitted'] {
  return ((eventName?: string) => {
    if (eventName) {
      const entries = emissions[eventName]
      return entries?.map(args => [...args])
    }
    return Object.fromEntries(
      Object.entries(emissions).map(([name, entries]) => [name, entries.map(args => [...args])]),
    ) as EmittedEventMap
  }) as WevuTestWrapper['emitted']
}

export function applyGlobalOptions(runtimeApp: RuntimeApp<any, any, any>, options: Pick<MountOptions, 'global'>) {
  const globalOptions = options.global
  if (!globalOptions) {
    return
  }

  Object.assign(runtimeApp.config.globalProperties, globalOptions.config?.globalProperties)
  Object.assign(runtimeApp.config.globalProperties, globalOptions.mocks)

  if (globalOptions.provide instanceof Map) {
    for (const [key, value] of globalOptions.provide) {
      runtimeApp.provide(key, value)
    }
  }
  else if (globalOptions.provide) {
    for (const key of Reflect.ownKeys(globalOptions.provide)) {
      runtimeApp.provide(key, globalOptions.provide[key as keyof typeof globalOptions.provide])
    }
  }

  for (const pluginEntry of globalOptions.plugins ?? []) {
    if (Array.isArray(pluginEntry)) {
      const [plugin, ...pluginOptions] = pluginEntry
      runtimeApp.use(plugin as any, ...pluginOptions)
    }
    else {
      runtimeApp.use(pluginEntry as any)
    }
  }
}
