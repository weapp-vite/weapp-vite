import type { BuildTarget, CompilerContext } from '../../context'
import { fdir as Fdir } from 'fdir'
import path from 'pathe'
import picomatch from 'picomatch'
import { defaultAssetExtensions, defaultExcluded } from '../../defaults'
import { normalizePath } from '../../utils/path'

/** 构建收集和开发监听使用同一份复制资源规则，避免隐式依赖其他插件的目录监听。 */
export function createAssetSourcePlan(
  config: CompilerContext['configService'],
  outDir: string,
  target: BuildTarget,
  isGenerated?: (file: string) => boolean,
) {
  const copy = config.weappViteConfig?.copy
  const include = Array.isArray(copy?.include) ? copy.include : []
  const exclude = Array.isArray(copy?.exclude) ? copy.exclude : []
  const filter = copy?.filter
  const roots = target === 'plugin'
    ? config.absolutePluginRoot ? [config.absolutePluginRoot] : []
    : [config.absoluteSrcRoot]
  const patterns = [`**/*.{${defaultAssetExtensions.join(',')}}`, ...include]
  const ignored = [...defaultExcluded, path.resolve(config.cwd, `${outDir}/**/*`), ...exclude]
  const includeMatcher = picomatch(patterns.map(normalizePath), { dot: false })
  const ignoreMatcher = picomatch(ignored.map(normalizePath), { dot: true })
  const ignoredDirectories = picomatch(defaultExcluded.filter(pattern => pattern.endsWith('/**')), { dot: true })
  const outputRoot = normalizePath(path.resolve(config.cwd, outDir))
  const contains = (root: string, file: string) => {
    const relative = path.relative(root, file)
    return relative === '' || (relative !== '..' && !relative.startsWith('../') && !path.isAbsolute(relative))
  }
  const variants = (file: string) => {
    const result = new Set([normalizePath(file)])
    for (const root of [...roots, config.absoluteSrcRoot, config.cwd]) {
      const relative = path.relative(root, file)
      if (relative && contains(root, file)) {
        result.add(normalizePath(relative))
      }
    }
    return [...result]
  }
  const isIgnored = (file: string) => contains(outputRoot, normalizePath(file))
    || isGenerated?.(file) === true
    || variants(file).some(value => ignoreMatcher(value))
  const matchesPath = (file: string) => roots.some(root => contains(root, file))
    && !isIgnored(file)
    && variants(file).some(value => includeMatcher(value))
  return {
    roots,
    isIgnored,
    matchesPath,
    // copy.exclude 按文件匹配；仅目录名命中不能证明其所有后代都被排除。
    ignoresDirectory: (file: string) => contains(outputRoot, normalizePath(file))
      || variants(file).some(value => ignoredDirectories(value)),
    async scan(ignoresWatchDirectory?: (directory: string) => boolean) {
      const files = new Set<string>()
      for (const root of roots) {
        const crawler = new Fdir({ includeDirs: false, pathSeparator: '/' }).withFullPaths()
        if (ignoresWatchDirectory && !filter) {
          if (ignoresWatchDirectory(root)) {
            continue
          }
          crawler.exclude((_name, directory) => ignoresWatchDirectory(directory))
        }
        const entries = await crawler.crawl(root).withPromise()
        for (const file of entries) {
          if (matchesPath(file)) {
            files.add(file)
          }
        }
      }
      const candidates = [...files]
      if (!filter) {
        return candidates
      }
      // 构建和监听向 copy.filter 提供相同的候选、索引和顺序。
      const selected = candidates.filter(filter)
      if (!ignoresWatchDirectory) {
        return selected
      }
      const excludedDirs = new Map<string, boolean>()
      const hasIgnoredAncestor = (dir: string): boolean => {
        const cached = excludedDirs.get(dir)
        if (cached !== undefined) {
          return cached
        }
        const parent = path.dirname(dir)
        const excluded = ignoresWatchDirectory(dir)
          || (parent !== dir && roots.some(root => contains(root, parent)) && hasIgnoredAncestor(parent))
        excludedDirs.set(dir, excluded)
        return excluded
      }
      return selected.filter(file => !hasIgnoredAncestor(path.dirname(file)))
    },
  }
}
