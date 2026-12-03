/// <reference types="vite/client" />
import appScript from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/app.js?raw'
import appJson from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/app.json?raw'
import detailScript from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/detail/index.js?raw'
import detailJson from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/detail/index.json?raw'
import detailTemplate from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/detail/index.wxml?raw'
import homeScript from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/home/index.js?raw'
import homeJson from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/home/index.json?raw'
import homeTemplate from '../../../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src/pages/home/index.wxml?raw'

export const navigationEventChannelFiles: Array<[string, string]> = [
  ['app.js', appScript],
  ['app.json', appJson],
  ['pages/home/index.js', homeScript],
  ['pages/home/index.json', homeJson],
  ['pages/home/index.wxml', homeTemplate],
  ['pages/detail/index.js', detailScript],
  ['pages/detail/index.json', detailJson],
  ['pages/detail/index.wxml', detailTemplate],
]
