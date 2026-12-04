/// <reference types="vite/client" />
import appScript from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/app.js?raw'
import appJson from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/app.json?raw'
import childScript from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/child/index.js?raw'
import childJson from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/child/index.json?raw'
import childTemplate from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/child/index.wxml?raw'
import panelScript from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/panel/index.js?raw'
import panelJson from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/panel/index.json?raw'
import panelTemplate from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/components/panel/index.wxml?raw'
import pageScript from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/pages/index/index.js?raw'
import pageJson from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/pages/index/index.json?raw'
import pageTemplate from '../../../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src/pages/index/index.wxml?raw'

export const selectorQueryBoundaryFiles: Array<[string, string]> = [
  ['project.config.json', '{"miniprogramRoot":"."}'],
  ['app.js', appScript],
  ['app.json', appJson],
  ['pages/index/index.js', pageScript],
  ['pages/index/index.json', pageJson],
  ['pages/index/index.wxml', pageTemplate],
  ['components/panel/index.js', panelScript],
  ['components/panel/index.json', panelJson],
  ['components/panel/index.wxml', panelTemplate],
  ['components/child/index.js', childScript],
  ['components/child/index.json', childJson],
  ['components/child/index.wxml', childTemplate],
]
