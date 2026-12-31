import { Button, Text, useLoad, usePullDownRefresh, useReachBottom, useShow, View } from '@weapp-vite/react'
import { useState } from 'react'
import { readLifecycleLog, recordLifecycle } from '../../lifecycle-log'

function LifecycleLog() {
  const [log, setLog] = useState('')
  const record = (event: string) => {
    recordLifecycle(`child:${event}`)
    setLog(readLifecycleLog())
  }
  useLoad(() => record('load'))
  useShow(() => record('show'))
  usePullDownRefresh(() => record('refresh'))
  useReachBottom(() => record('bottom'))
  return <Text id="log">{log}</Text>
}

function EntryDynamicPage() {
  const [items, setItems] = useState(['a'])
  useLoad(() => recordLifecycle('dynamic:load'))
  useShow(() => recordLifecycle('dynamic:show'))
  return (
    <View className="page">
      <LifecycleLog />
      <Button id="append" onTap={() => setItems(value => [...value, 'b'])}>append</Button>
      {items.map((item, index) => <Text key={index} className="item">{item}</Text>)}
    </View>
  )
}

export default EntryDynamicPage
