import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export function sharedTaroCheckoutPath(workspace, checkout = process.env.WEAPP_VITE_TARO_CHECKOUT) {
  return path.resolve(checkout ?? path.join(workspace, '.tmp/shared-hosts/taro'))
}

export async function inspectSharedTaroPreparation({ workspace, checkout } = {}) {
  const root = workspace ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const destination = path.join(root, '.tmp/shared-hosts')
  const taroCheckout = sharedTaroCheckoutPath(root, checkout)
  try {
    await access(destination)
  }
  catch {
    return { status: 'missing', checkout: taroCheckout }
  }

  try {
    await access(path.join(taroCheckout, 'packages/vite-plugin-taro/src/index.ts'))
    const artifacts = JSON.parse(await readFile(path.join(destination, 'artifacts.json'), 'utf8'))
    const expectedSources = JSON.parse(await readFile(path.join(root, 'integrations/shared-hmr-tailwind/sources.json'), 'utf8'))
    if (!artifacts || typeof artifacts !== 'object' || !Array.isArray(artifacts.artifacts) || artifacts.artifacts.length === 0) {
      throw new Error('Invalid shared host artifacts')
    }
    if (JSON.stringify(artifacts.sources) !== JSON.stringify(expectedSources)) {
      throw new Error('Shared host sources do not match the pinned revisions')
    }
    return { status: 'ready', checkout: taroCheckout }
  }
  catch {
    return { status: 'partial', checkout: taroCheckout }
  }
}
