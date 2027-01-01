import { useShareAppMessage, View } from '@weapp-vite/react'
import { ScrollPanel } from './scroll-panel'

export default function EntryEventsPage() {
  useShareAppMessage(({ from }) => from === 'menu' ? { title: 'page' } : undefined)
  return (
    <View style={{ height: '3000px' }}>
      <ScrollPanel />
    </View>
  )
}
