import { Button, Text, useHide, useLoad, useReady, useRouter, useShow, useUnload, View } from '@weapp-vite/react'
import { useState } from 'react'
import { readLifecycleLog, recordLifecycle } from '../../lifecycle-log'

export default function EntryPage() {
  const { params, path } = useRouter()
  const [count, setCount] = useState(0)
  const [log, setLog] = useState('')
  const record = (event: string) => {
    recordLifecycle(`entry-${params.id}:${event}`)
    setLog(readLifecycleLog())
  }
  useLoad(query => record(`load(${query.id})`))
  useShow(() => record('show'))
  useReady(() => record('ready'))
  useHide(() => record('hide'))
  useUnload(() => record('unload'))

  return (
    <View className="page">
      <Text id="route">{`${path}?id=${params.id}`}</Text>
      <Text id="log">{log}</Text>
      <Button id="increment" onTap={() => setCount(value => value + 1)}>{`count:${count}`}</Button>
    </View>
  )
}
