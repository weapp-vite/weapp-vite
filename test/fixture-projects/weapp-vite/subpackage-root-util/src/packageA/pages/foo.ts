import { buildMainSharedMessage } from '@/utils/mainShared'
import { buildRootOnlyMessage } from '@/utils/rootOnly'
import { buildSubSharedMessage } from '@/utils/subShared'

Page({
  data: {
    message: [
      buildRootOnlyMessage('packageA'),
      buildSubSharedMessage('packageA-foo'),
      buildMainSharedMessage('packageA-foo'),
    ],
  },
  onLoad() {
    console.log('packageA foo ready')
  },
})
