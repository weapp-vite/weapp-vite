type ReleaseScreenAwake = () => void

export interface NativeScreenAwakeHost {
  /** 原生小游戏的屏幕常亮开关；同一 SDK 的多个游戏共享该开关。 */
  setKeepScreenOn?: (options: { keepScreenOn: boolean, success: () => void, fail: () => void }) => void
}

export interface MiniGameScreenAwakeHost extends NativeScreenAwakeHost {
  /** 申请前台常亮并立即返回释放函数；宿主可在后台完成申请。 */
  acquireScreenAwake?: () => ReleaseScreenAwake | undefined
}

const nativeScreens = new WeakMap<NativeScreenAwakeHost, ReturnType<typeof createNativeScreen>>()

function createNativeScreen(host: NativeScreenAwakeHost, set: NonNullable<NativeScreenAwakeHost['setKeepScreenOn']>) {
  let users = 0
  let foreground = 0
  let enabledIn: number | undefined
  let applying = false

  function apply(keepScreenOn: boolean): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        set.call(host, { keepScreenOn, success: () => resolve(true), fail: () => resolve(false) })
      }
      catch {
        resolve(false)
      }
    })
  }

  async function sync() {
    if (applying) {
      return
    }
    applying = true
    let desired = users > 0 ? foreground : undefined
    // 串行写开关；后台后重新进入前台，即使旧的开启回执晚到也重新申请。
    while (desired !== enabledIn) {
      if (await apply(desired !== undefined)) {
        enabledIn = desired
      }
      const current = users > 0 ? foreground : undefined
      if (current === desired) {
        break
      }
      desired = current
    }
    applying = false
  }

  return {
    acquire(): ReleaseScreenAwake {
      let held = true
      if (users++ === 0) {
        foreground++
      }
      void sync()
      return () => {
        if (held) {
          held = false
          users--
          void sync()
        }
      }
    },
  }
}

export function acquireNativeScreenAwake(host: NativeScreenAwakeHost): ReleaseScreenAwake | undefined {
  let screen = nativeScreens.get(host)
  if (!screen) {
    const set = host.setKeepScreenOn
    if (!set) {
      return
    }
    screen = createNativeScreen(host, set)
    nativeScreens.set(host, screen)
  }
  return screen.acquire()
}

export function createGameScreenAwake(host: MiniGameScreenAwakeHost) {
  let active: object | undefined
  let release: ReleaseScreenAwake | undefined
  return {
    resume() {
      if (active) {
        return
      }
      const request = {}
      active = request
      try {
        const acquire = host.acquireScreenAwake
        const cleanup = acquire ? acquire.call(host) : acquireNativeScreenAwake(host)
        if (active === request) {
          release = cleanup
        }
        else {
          cleanup?.()
        }
      }
      catch {
        // 宿主拒绝常亮或不支持时不影响游戏。
      }
    },
    pause() {
      active = undefined
      const cleanup = release
      release = undefined
      cleanup?.()
    },
  }
}
