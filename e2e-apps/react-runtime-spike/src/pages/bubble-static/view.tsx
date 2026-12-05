import type { HostEventHandler } from '@weapp-vite/react'
import { createNativeComponent, Text, View } from '@weapp-vite/react'
import { useState } from 'react'

const NativeLeaf = createNativeComponent('native-leaf')
const ReactLeaf = createNativeComponent<{ onChange: HostEventHandler }>('react-leaf')

export function EventProbe() {
  const [log, setLog] = useState<string[]>(['ready'])
  const [innerClicks, setInnerClicks] = useState(0)
  const record = (name: string) => setLog(previous => [...previous, name])
  const stop: HostEventHandler = (event) => {
    event.stopPropagation()
    record('stop')
  }
  return (
    <View>
      <View onTap={() => record('outer')}>
        <View onTap={() => record('middle')}>
          <Text id="normal" onTap={() => record('normal')}>Normal</Text>
          <Text id="stop" onTap={stop}>Stop</Text>
          <Text id="passive">Passive</Text>
          <NativeLeaf id="native-bridge" onTapCapture={() => record('bridge')} />
          <ReactLeaf
            id="nested-root"
            onChange={() => setInnerClicks(previous => previous + 1)}
            onTap={(event) => {
              event.stopPropagation()
              record('nested')
            }}
          />
        </View>
      </View>
      <Text id="summary">{log.join('|')}</Text>
      <Text id="inner-clicks">{innerClicks}</Text>
    </View>
  )
}
