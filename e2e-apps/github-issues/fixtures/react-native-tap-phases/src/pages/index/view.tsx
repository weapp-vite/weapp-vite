import { createNativeComponent, Text, View } from '@weapp-vite/react'
import { useState } from 'react'

const Card = createNativeComponent('native-card')

export function TapPhasePage() {
  const [calls, setCalls] = useState<string[]>([])
  const record = (phase: string) => setCalls(current => [...current, phase])
  return (
    <View>
      <Card
        id="paired"
        onTapCapture={() => record('capture')}
        onTap={() => record('bubble')}
      />
      <View onTap={() => record('ancestor-bubble')}>
        <Card id="capture-only" onTapCapture={() => record('capture-only')} />
      </View>
      <Text id="events">{calls.join('|') || 'ready'}</Text>
    </View>
  )
}
