export const MAIN_SHARED_MARKER = '__MAIN_SHARED_UTIL_MARKER__'

export function buildMainSharedMessage(origin: string) {
  return `${MAIN_SHARED_MARKER}:${origin}`
}
