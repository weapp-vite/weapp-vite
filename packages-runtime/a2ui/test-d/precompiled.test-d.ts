import type { A2uiPrecompiledBuild } from '@wevu/a2ui/precompile'
import type { A2uiNode, A2uiSession } from '@wevu/a2ui/precompiled'
import { precompileA2ui } from '@wevu/a2ui/precompile'
import { createA2uiSession } from '@wevu/a2ui/precompiled'
import { expectError, expectType } from 'tsd'

expectType<Promise<A2uiPrecompiledBuild>>(precompileA2ui({
  catalogs: [{ catalogId: 'https://example.test/catalog', protocolVersion: '1.0' }],
  subpackageRoot: 'pages/a2ui',
}))
expectType<A2uiSession>(createA2uiSession({
  catalogId: 'https://example.test/catalog',
  onSurfaces(views) {
    expectType<readonly string[] | undefined>(views[0]?.root.writableBindings)
  },
  onAction() {},
}))
expectError(createA2uiSession({ catalog: {}, onSurfaces() {}, onAction() {} }))
declare const node: A2uiNode
expectType<readonly string[] | undefined>(node.writableBindings)
