export const SUB_SHARED_MARKER = '__SUB_SHARED_UTIL_MARKER__'

export function buildSubSharedMessage(origin: string) {
  return `${SUB_SHARED_MARKER}:${origin}`
}
