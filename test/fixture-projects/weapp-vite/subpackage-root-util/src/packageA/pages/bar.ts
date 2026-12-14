import { buildSubSharedMessage } from '@/utils/subShared'

Page({
  data: {
    message: buildSubSharedMessage('packageA-bar'),
  },
  onLoad() {
    console.log('packageA bar ready')
  },
})
