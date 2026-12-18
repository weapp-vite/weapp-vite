export async function loadVendor() {
  const { lazyVendor } = await import('fake-pkg/lazy.js')
  return lazyVendor
}
