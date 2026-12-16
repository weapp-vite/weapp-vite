// @ts-expect-error 此模块由 browser E2E 配置在 Node 侧读取真实 fixture 和 HMR runtime 后提供。
import sources from 'virtual:stateful-vue-component-fixture'
import { expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'

it('keeps the latest parent and Vue child DOM state through consecutive bridge patches', async () => {
  const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(sources as Array<[string, string]>) })
  const preview = document.createElement('div')
  document.body.append(preview)
  const render = () => preview.innerHTML = session.renderCurrentPage().wxml
  const action = (selector: string, event = {}) => {
    render()
    const node = preview.querySelector(selector)!
    expect(node).not.toBeNull()
    const method = node.getAttribute('data-sim-tap') ?? node.getAttribute('bindinput')
    expect(method).toBeTruthy()
    session.callScopeMethod(node.getAttribute('data-sim-scope')!, method!, { type: 'tap', currentTarget: { dataset: { wiTap: node.getAttribute('data-wi-tap') } }, ...event })
  }
  try {
    const page = session.reLaunch('/pages/index/index')
    let child = page.selectComponent!('#vue-counter')
    const check = async (parent: string, counter: string, result: string, marker: string, input = 'held-input') => {
      await page.flush()
      render()
      expect(preview.querySelector('.parent-count')?.textContent).toBe(parent)
      expect(preview.querySelector('.child-count')?.textContent).toBe(counter)
      expect(preview.querySelector('.child-store-count')?.textContent).toBe(counter)
      expect(preview.querySelector('.child-result')?.textContent).toBe(result)
      expect(preview.querySelector('.child-marker')?.textContent).toBe(marker)
      expect(preview.querySelector('.input')?.getAttribute('value')).toBe(input)
      expect(session.getCurrentPages()[0]).toBe(page)
      expect(page.selectComponent!('#vue-counter')).toBe(child)
    }
    await check('0', '0', 'ready', 'STATEFUL-VUE-BASE', '')
    action('.input', { detail: { value: 'held-input' } })
    action('.parent-increment')
    action('.child-increment')
    action('.child-increment')
    await check('1', '2', 'step:1', 'STATEFUL-VUE-BASE')
    await action('.patch')
    await check('1', '2', 'step:1', 'STATEFUL-VUE-PATCHED')
    action('.child-increment')
    await check('1', '4', 'step:2', 'STATEFUL-VUE-PATCHED')
    await action('.repatch')
    await check('1', '4', 'step:2', 'STATEFUL-VUE-PATCHED')
    action('.child-increment')
    await check('1', '7', 'step:3', 'STATEFUL-VUE-PATCHED')
    await action('.restore')
    await check('1', '7', 'step:3', 'STATEFUL-VUE-BASE')
    action('.child-increment')
    action('.parent-increment')
    await check('2', '8', 'step:1', 'STATEFUL-VUE-BASE')
    // 对齐 IDE 模板热更新：宿主替换组件时抑制用户生命周期，但必须销毁旧响应式实例。
    const detached = child!
    page.detachChildForHmr()
    session.renderCurrentPage()
    expect(detached.__wevu).toBeUndefined()
    const detachedCount = detached.data.storeCount
    expect(detachedCount).toBe(8)
    page.attachChildForHmr()
    session.renderCurrentPage()
    page.finishHostReplacement()
    child = page.selectComponent!('#vue-counter')
    expect(child).not.toBe(detached)
    action('.child-increment')
    await check('2', '9', 'step:1', 'STATEFUL-VUE-BASE')
    expect(detached.data.storeCount).toBe(detachedCount)

    await action('.patch')
    await page.reLaunch()
    const nextPage = session.getCurrentPages().at(-1)!
    await nextPage.flush()
    render()
    expect(nextPage).not.toBe(page)
    expect(nextPage.selectComponent!('#vue-counter')).not.toBe(child)
    expect(preview.querySelector('.parent-count')?.textContent).toBe('0')
    expect(preview.querySelector('.child-count')?.textContent).toBe('0')
    expect(preview.querySelector('.child-store-count')?.textContent).toBe('9')
    expect(preview.querySelector('.child-result')?.textContent).toBe('ready')
    expect(preview.querySelector('.child-marker')?.textContent).toBe('STATEFUL-VUE-PATCHED')
    expect(preview.querySelector('.input')?.getAttribute('value')).toBe('')
  }
  finally {
    session.close()
    preview.remove()
  }
})
