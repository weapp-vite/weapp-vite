import { Button, Text, View } from '@weapp-vite/react'
import { useState } from 'react'

function Row({ id }: { id: string }) {
  const [count, setCount] = useState(0)
  return <Button id={`row-${id}`} onTap={() => setCount(value => value + 1)}>{`${id}:${count}`}</Button>
}

export function KeyedOrderPage() {
  const [ids, setIds] = useState(['a', 'b', 'c'])
  const [showB, setShowB] = useState(true)
  const rows = showB ? ids : ids.filter(id => id !== 'b')

  return (
    <View id="keyed-list">
      {rows.map(id => <Row key={id} id={id} />)}
      <Text id="tail">固定兄弟</Text>
      <Button id="reverse" onTap={() => setIds(current => [...current].reverse())}>倒序</Button>
      <Button id="toggle-b" onTap={() => setShowB(current => !current)}>{showB ? '移除 b' : '插回 b'}</Button>
    </View>
  )
}
