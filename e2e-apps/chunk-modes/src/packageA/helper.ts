import { vendorMarker } from 'fake-pkg'

export const issue1501LazyValue = `vendor:${vendorMarker}`

export async function loadVendor() {
  const { lazyVendor } = await import('fake-pkg/lazy.js')
  return lazyVendor
}
