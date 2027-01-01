import { Text, usePageScroll, useShareAppMessage } from '@weapp-vite/react'
import { useState } from 'react'

export function ScrollPanel() {
  const [scrollTop, setScrollTop] = useState(0)
  usePageScroll(options => setScrollTop(options.scrollTop))
  useShareAppMessage(({ from }) => ({ title: `panel:${from}` }))
  return <Text id="scroll">{`scroll:${Math.round(scrollTop)}`}</Text>
}
