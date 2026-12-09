import type { OutputAsset } from 'rolldown'
import { readdir, readFile, realpath } from 'node:fs/promises'
import path from 'pathe'
import { pruneOwnedAssetFiles } from '../plugins/asset/prune'
import { loadHostRolldownBuild } from '../runtime/viteHost/engine'

type ProjectConfigAsset = Pick<OutputAsset, 'fileName' | 'source'>

/** 已枚举的子项可能被监听中的删除操作撤销，根目录和其他读取错误仍须报告。 */
async function readCollectedPath<T>(read: () => Promise<T>, required: boolean): Promise<T | undefined> {
  try {
    return await read()
  }
  catch (error) {
    if (!required && error !== null && typeof error === 'object' && 'code' in error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      return undefined
    }
    throw error
  }
}

/** 平台项目目录独立发布，禁止覆盖由主编译持有的小程序目录。 */
export async function collectProjectConfigAssets(sourceDir: string, outputRoot: string, outDir: string, watch?: (file: string) => void) {
  const assets: ProjectConfigAsset[] = []
  async function visit(dir: string, required = false) {
    if (watch) {
      const watched = await readCollectedPath(() => realpath(dir), required)
      if (watched === undefined) {
        return
      }
      watch(path.normalize(watched))
    }
    const entries = await readCollectedPath(() => readdir(dir, { withFileTypes: true }), required)
    if (entries === undefined) {
      return
    }
    for (const entry of entries) {
      const file = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        throw new Error(`[weapp-vite] 平台项目配置目录不支持符号链接：${path.relative(sourceDir, file)}`)
      }
      const fileName = path.relative(sourceDir, file)
      const target = path.resolve(outputRoot, fileName)
      const relative = path.relative(path.resolve(outDir), target)
      if (!relative || (!relative.startsWith('../') && relative !== '..' && !path.isAbsolute(relative))) {
        throw new Error(`[weapp-vite] 平台项目配置不能覆盖小程序输出：${fileName}`)
      }
      if (entry.isDirectory()) {
        await visit(file)
      }
      else if (entry.isFile()) {
        if (watch) {
          const watched = await readCollectedPath(() => realpath(file), false)
          if (watched === undefined) {
            continue
          }
          watch(path.normalize(watched))
        }
        const source = await readCollectedPath(() => readFile(file), false)
        if (source !== undefined) {
          assets.push({ fileName, source })
        }
      }
    }
  }
  await visit(sourceDir, true)
  return assets
}

/** 使用宿主配套引擎写出平台配置，写入失败时不删除上一轮文件。 */
async function writeProjectConfigAssets(outputRoot: string, assets: ProjectConfigAsset[], onWritten: () => void) {
  const entry = '\0weapp-vite-project-config-output'
  const { rolldown } = await loadHostRolldownBuild()
  const bundle = await rolldown({
    input: entry,
    logLevel: 'silent',
    plugins: [{
      name: 'weapp-vite:project-config-writer',
      resolveId: id => id === entry ? entry : undefined,
      load: id => id === entry ? 'export {}' : undefined,
      generateBundle(_options, output) {
        for (const [name, item] of Object.entries(output)) {
          if (item.type === 'chunk' && item.facadeModuleId === entry) {
            delete output[name]
          }
        }
        for (const asset of assets) {
          this.emitFile({ type: 'asset', ...asset })
        }
      },
    }],
  })
  try {
    await bundle.write({ dir: outputRoot, format: 'es' })
    onWritten()
  }
  finally {
    await bundle.close()
  }
}

interface OutputRootState {
  planned: ReadonlySet<string>
  pending?: ReadonlySet<string>
  published: Set<string>
  writing?: Promise<void>
}

/** 同一会话根据当前计划过滤监听，用原生写出的结果确认清理归属。 */
export class ProjectConfigOutput {
  private readonly roots = new Map<string, OutputRootState>()

  private getState(root: string) {
    let state = this.roots.get(root)
    if (!state) {
      state = { planned: new Set(), published: new Set() }
      this.roots.set(root, state)
    }
    return state
  }

  plan(root: string, assets: ProjectConfigAsset[]) {
    this.getState(root).planned = new Set(assets.map(asset => asset.fileName))
  }

  has(file: string) {
    for (const [root, state] of this.roots) {
      const name = path.relative(root, file)
      if (state.planned.has(name) || state.pending?.has(name) || state.published.has(name)) {
        return true
      }
    }
    return false
  }

  publish(root: string, assets: ProjectConfigAsset[]) {
    const state = this.getState(root)
    const current = new Set(assets.map(asset => asset.fileName))
    const planned = state.planned
    const next = (state.writing ?? Promise.resolve()).catch(() => {}).then(async () => {
      state.pending = current
      try {
        const retired = [...state.published].filter(file => !current.has(file))
        await writeProjectConfigAssets(root, assets, () => {
          // Native write 返回成功后，才有证据接管这些路径。失败没有逐文件写出回执。
          for (const file of current) {
            state.published.add(file)
          }
        })
        if (state.planned === planned) {
          state.planned = current
        }
        await pruneOwnedAssetFiles(root, retired, (fileName) => {
          state.published.delete(fileName)
        })
      }
      finally {
        state.pending = undefined
      }
    })
    state.writing = next
    return next
  }
}
