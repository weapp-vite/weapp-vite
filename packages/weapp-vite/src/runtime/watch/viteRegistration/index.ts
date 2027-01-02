import type { Stats } from 'node:fs'
import type { ViteDevServer } from 'vite'
import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { compileIgnored } from '../ignored'

type RegistrationState = 'registered' | 'disabled' | 'closed'
const REALPATH_BATCH_SIZE = 32
const editorTemporaryFile = /\..*\.(?:swp|swx)$|~$|\.subl.*\.tmp/

function missing(error: unknown) {
  return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')
}

function ignorePredicate(watcher: ViteDevServer['watcher']) {
  const options = watcher.options
  const ignored = compileIgnored(options.ignored, options.cwd)
  return (file: string, stats: Stats) => {
    if (options.atomic && editorTemporaryFile.test(file)) {
      return true
    }
    return ignored(file, stats)
  }
}

/** 只证明本代已存在输入已登记；实际保存交付由原生宿主和端到端契约验证。 */
export function createViteInputRegistration(server: ViteDevServer, roots: string[]) {
  const completion = Promise.withResolvers<RegistrationState>()
  const watcher = server.watcher
  const preserveSymlinks = server.config.resolve?.preserveSymlinks === true
  let finished = false
  let cancelled = false
  let closing: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let unregisterError = () => {}
  const pending = new Set<string>()
  const operations = new Set<Promise<void>>()
  const lateFailures = new Set<unknown>()
  const track = (operation: Promise<void>) => {
    operations.add(operation)
    void operation.then(() => operations.delete(operation), () => operations.delete(operation))
    return operation
  }
  const normalize = (file: string) => {
    const resolved = path.resolve(file)
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved
  }
  const cleanup = () => {
    clearTimeout(timer)
    clearTimeout(deadline)
    unregisterError()
    pending.clear()
  }
  const finish = (state: RegistrationState) => {
    if (!finished) {
      finished = true
      cleanup()
      completion.resolve(state)
    }
  }
  function fail(error: unknown) {
    if (cancelled) {
      lateFailures.add(error)
    }
    if (!finished) {
      finished = true
      cleanup()
      completion.reject(error)
    }
  }
  const collect = async (file: string, depth: number, ancestors: Set<string>, ignored: ReturnType<typeof ignorePredicate>) => {
    if (finished) {
      return
    }
    let info: Stats
    try {
      info = await lstat(file)
      if (info.isSymbolicLink()) {
        if (watcher.options.followSymlinks === false) {
          return
        }
        info = await stat(file)
      }
      if (ignored(file, info)) {
        return
      }
      if (info.isDirectory()) {
        if (watcher.options.depth !== undefined && depth > watcher.options.depth) {
          return
        }
        const identity = await realpath(file)
        if (ancestors.has(identity)) {
          return
        }
        const next = new Set([...ancestors, identity])
        for (const name of await readdir(file)) {
          await collect(path.join(file, name), depth + 1, next, ignored)
        }
      }
      else if (info.isFile()) {
        pending.add(normalize(preserveSymlinks ? file : await realpath(file).catch(() => file)))
      }
    }
    catch (error) {
      if (!missing(error) && !(watcher.options.ignorePermissionErrors && ['EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? ''))) {
        throw error
      }
    }
  }
  const check = async () => {
    if (finished) {
      return
    }
    try {
      const base = watcher.options.cwd ?? process.cwd()
      const watched = Object.entries(watcher.getWatched())
      // 优先核对同名文件，仍需 realpath 防止文件在扫描后被替换成链接。
      // 只有未命中的输入才需要检查其他逻辑路径指向的物理文件。
      const verify = async (paths: string[]) => {
        const resolved = await Promise.all(paths.map(file => realpath(file).catch(() => file)))
        for (const file of resolved) {
          pending.delete(normalize(file))
        }
      }
      const batch: string[] = []
      const aliases: string[] = []
      for (const [directory, files] of watched) {
        if (!pending.size || finished) {
          break
        }
        for (const file of files) {
          const candidate = path.resolve(base, directory, file)
          if (preserveSymlinks) {
            pending.delete(normalize(candidate))
          }
          else if (pending.has(normalize(candidate))) {
            batch.push(candidate)
            if (batch.length === REALPATH_BATCH_SIZE) {
              await verify(batch)
              batch.length = 0
              if (finished || !pending.size) {
                break
              }
            }
          }
          else {
            aliases.push(candidate)
          }
        }
      }
      if (batch.length && !finished) {
        await verify(batch)
      }
      for (let i = 0; i < aliases.length; i += REALPATH_BATCH_SIZE) {
        if (finished || !pending.size) {
          break
        }
        await verify(aliases.slice(i, i + REALPATH_BATCH_SIZE))
      }
      for (const file of pending) {
        try {
          await lstat(file)
        }
        catch (error) {
          if (missing(error)) {
            pending.delete(file)
          }
          else {
            throw error
          }
        }
      }
      if (!pending.size) {
        finish('registered')
      }
      else if (!finished) {
        timer = setTimeout(() => {
          void track(check())
        }, 10)
      }
    }
    catch (error) {
      fail(error)
    }
  }
  if (server.config.server.watch === null) {
    finish('disabled')
  }
  else if (server.config.experimental.bundledDev) {
    finish('registered')
  }
  else {
    watcher.on('error', fail)
    unregisterError = () => {
      watcher.off('error', fail)
    }
    deadline = setTimeout(() => fail(new Error('[weapp-vite] 初始源码监听登记超时，开发产物尚未就绪。')), 30_000)
    void track((async () => {
      const ignored = ignorePredicate(watcher)
      const watchRoots = await Promise.all(roots.map(async (root) => {
        const resolved = path.resolve(root)
        if (preserveSymlinks) {
          return resolved
        }
        try {
          return await realpath(resolved)
        }
        catch (error) {
          if (!missing(error)) {
            throw error
          }
          return resolved
        }
      }))
      let configRoot = server.config.root
      if (!preserveSymlinks) {
        try {
          configRoot = await realpath(configRoot)
        }
        catch (error) {
          if (!missing(error)) {
            throw error
          }
        }
      }
      for (const root of watchRoots) {
        const relative = path.relative(configRoot, root)
        const depth = relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
          ? relative.split(path.sep).length
          : 0
        await collect(root, depth, new Set(), ignored)
      }
      await check()
    })().catch(fail))
  }
  const cancel = () => {
    cancelled = true
    finish('closed')
  }
  return {
    ready: completion.promise,
    cancel,
    close: () => {
      cancel()
      return closing ??= (async () => {
        await Promise.allSettled([...operations])
        const errors = [...lateFailures]
        if (errors.length) {
          throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Input registration cleanup failed', { cause: errors[0] })
        }
      })()
    },
  }
}
