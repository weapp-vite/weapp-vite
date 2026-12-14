import { buildMainSharedMessage } from '@/utils/mainShared'

Page({
  data: {
    message: `Main package page:${buildMainSharedMessage('index')}`,
  },
  onLoad() {
    console.log('index page ready')
  },
})
