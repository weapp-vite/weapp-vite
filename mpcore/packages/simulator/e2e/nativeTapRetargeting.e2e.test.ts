import { expect, it } from 'vitest'
import { page as browserPage } from 'vitest/browser'
import { createApp, h, ref } from 'vue'
import DevicePreview from '../../../demos/web/src/components/DevicePreview.vue'
import { useWorkbenchSession } from '../../../demos/web/src/composables/useWorkbenchSession'
import { createBrowserVirtualFiles } from '../src/browser'
import { nativeTapRetargetingCases, nativeTapRetargetingFiles } from '../test/helpers/nativeTapRetargeting'

it('retargets preview clicks when crossing native component and slot boundaries', async () => {
  const preview = document.createElement('div')
  preview.style.cssText = 'height: 1000px; width: 600px'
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
    workbench.loadSession('native-tap-retargeting', createBrowserVirtualFiles(nativeTapRetargetingFiles))
    const page = workbench.session.value!.getCurrentPages().at(-1)!
    for (const { label, trace } of nativeTapRetargetingCases) {
      await browserPage.getByText(label, { exact: true }).click()
      expect(page.takeTaps(), label).toEqual(trace)
    }
  }
  finally {
    workbench.session.value?.close()
    app.unmount()
    preview.remove()
  }
})
