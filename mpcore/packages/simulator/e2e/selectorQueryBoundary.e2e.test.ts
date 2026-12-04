import { expect, it, vi } from 'vitest'
import { page as browserPage } from 'vitest/browser'
import { createApp, h, ref } from 'vue'
import DevicePreview from '../../../demos/web/src/components/DevicePreview.vue'
import { useWorkbenchSession } from '../../../demos/web/src/composables/useWorkbenchSession'
import { createBrowserVirtualFiles } from '../src/browser'
import { selectorQueryBoundaryFiles } from '../test/helpers/selectorQueryBoundary'

it('reports scoped and deep query results after a real preview click without hiding private DOM', async () => {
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
    workbench.loadSession('selector-query-boundary', createBrowserVirtualFiles(selectorQueryBoundaryFiles))
    const shadow = Array.from(preview.querySelectorAll('*')).find(element => element.shadowRoot)!.shadowRoot!
    const results = () => ['page', 'panel', 'deep'].map(scope => shadow.querySelector(`#${scope}-result`)?.textContent)
    await vi.waitFor(() => expect(results()).toEqual(['waiting', 'waiting', 'waiting']))

    await browserPage.getByText('读取节点', { exact: true }).click()

    await vi.waitFor(() => expect(results()).toEqual(['public', 'private-panel', 'private-panel,private-child']))
    expect([...shadow.querySelectorAll('.probe')].map(node => node.id)).toEqual(['public', 'private-panel', 'private-child'])
  }
  finally {
    workbench.session.value?.close()
    app.unmount()
    preview.remove()
  }
})
