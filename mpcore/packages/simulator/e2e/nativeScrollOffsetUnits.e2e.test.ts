import { expect, it, vi } from 'vitest'
import { page as browserPage } from 'vitest/browser'
import { createApp, h, ref } from 'vue'
import appJs from '../../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src/app.js?raw'
import appJson from '../../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src/app.json?raw'
import pageJs from '../../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src/pages/index/index.js?raw'
import pageJson from '../../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src/pages/index/index.json?raw'
import pageWxml from '../../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src/pages/index/index.wxml?raw'
import DevicePreview from '../../../demos/web/src/components/DevicePreview.vue'
import { useWorkbenchSession } from '../../../demos/web/src/composables/useWorkbenchSession'
import { createBrowserVirtualFiles } from '../src/browser'

it('reports px and rpx offsets through preview clicks', async () => {
  const preview = document.createElement('div')
  document.body.append(preview)
  const viewport = ref({ height: 844, width: 390 })
  const workbench = useWorkbenchSession(viewport)
  const app = createApp({
    setup: () => () => h(DevicePreview, {
      markup: workbench.previewMarkup.value,
      styleText: workbench.previewStyles.value,
      route: workbench.currentRoute.value,
      viewportHeight: viewport.value.height,
      viewportWidth: viewport.value.width,
      onDispatchTap: workbench.handleDispatchTap,
      onSelectScope: workbench.handleSelectScope,
    }),
  })
  app.mount(preview)
  try {
    workbench.loadSession('native-scroll-offset-units', createBrowserVirtualFiles([
      ['app.js', appJs],
      ['app.json', appJson],
      ['pages/index/index.js', pageJs],
      ['pages/index/index.json', pageJson],
      ['pages/index/index.wxml', pageWxml],
    ]))
    const shadow = Array.from(preview.querySelectorAll('*')).find(element => element.shadowRoot)!.shadowRoot!
    for (const [control, expected] of [[null, '20,10'], ['使用 px', '100,60'], ['使用 rpx', '20,10']] as const) {
      if (control) {
        await browserPage.getByText(control, { exact: true }).click()
      }
      await vi.waitFor(() => expect(shadow.querySelector('#event')?.textContent).toBe(expected))
      await browserPage.getByText('读取偏移', { exact: true }).click()
      await vi.waitFor(() => expect(shadow.querySelector('#offset')?.textContent).toBe(expected))
    }
  }
  finally {
    workbench.session.value?.close()
    app.unmount()
    preview.remove()
  }
})
