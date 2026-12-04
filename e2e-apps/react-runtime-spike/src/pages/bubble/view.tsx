import type { HostEventHandler } from '@weapp-vite/react'
import { Text, View } from '@weapp-vite/react'
import { useState } from 'react'

export function EventProbe() {
  const [log, setLog] = useState<string[]>([])
  const [visible, setVisible] = useState(true)
  const record = (name: string) => setLog(previous => [...previous, name])
  const stop: HostEventHandler = (event) => {
    event.stopPropagation()
    record('stop')
  }
  const remove: HostEventHandler = (event) => {
    event.stopPropagation()
    setVisible(false)
    record('remove')
  }
  return (
    <View>
      <View onTap={() => record('outer')}>
        <View onTap={() => record('middle')}>
          <Text id="normal" onTap={() => record('normal')}>Normal</Text>
          <Text id="stop" onTap={stop}>Stop</Text>
          {visible ? <Text id="remove" onTap={remove}>Remove</Text> : null}
        </View>
      </View>
      <Text id="summary">{log.join('|')}</Text>
    </View>
  )
}
