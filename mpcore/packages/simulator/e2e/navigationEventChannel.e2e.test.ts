import { expect, it, vi } from 'vitest'
import { createApp, h, ref } from 'vue'
import DevicePreview from '../../../demos/web/src/components/DevicePreview.vue'
import { useWorkbenchSession } from '../../../demos/web/src/composables/useWorkbenchSession'
import { createBrowserVirtualFiles } from '../src/browser'
import { navigationEventChannelFiles } from '../test/helpers/navigationEventChannel'

it('returns replies to each opener through nested same-route browser preview taps', async () => {
  const mount = document.createElement('div')
  document.body.append(mount)
  const viewport = ref({ height: 844, width: 390 })
  const workbench = useWorkbenchSession(viewport)
  const app = createApp({
    setup: () => () => h(DevicePreview, {
      markup: workbench.previewMarkup.value,
      route: workbench.currentRoute.value,
      viewportHeight: viewport.value.height,
      viewportWidth: viewport.value.width,
      onDispatchTap: workbench.handleDispatchTap,
      onSelectScope: workbench.handleSelectScope,
    }),
  })
  try {
    app.mount(mount)
    workbench.loadSession('navigation-event-channel', createBrowserVirtualFiles(navigationEventChannelFiles))
    const shadow = Array.from(mount.querySelectorAll('*')).find(element => element.shadowRoot)!.shadowRoot!
    const click = (selector: string) => shadow.querySelector<HTMLElement>(selector)!.click()
    const text = (selector: string) => shadow.querySelector(selector)?.textContent

    await vi.waitFor(() => expect(text('#sender')).toBe('waiting'))
    click('#open')
    await vi.waitFor(() => expect(text('#message')).toBe('A to B'))
    click('#next')
    await vi.waitFor(() => expect(text('#message')).toBe('B to C'))
    click('#back')
    await vi.waitFor(() => expect([text('#message'), text('#reply')]).toEqual(['A to B', 'two']))
    click('#back')
    await vi.waitFor(() => expect([text('#sender'), text('#reply')]).toEqual(['connected', 'one']))
  }
  finally {
    workbench.session.value?.close()
    app.unmount()
    mount.remove()
  }
})
