import { Button, Text, View } from '@weapp-vite/react'
import { useState } from 'react'

// This private control is intentionally not the component mounted by the page entry.
function _AlternateAction() {
  return <Button id="alternative">Alternative action</Button>
}

export function CounterPage() {
  const [count, setCount] = useState(0)
  return (
    <View id="counter-page">
      <Text id="counter-heading">Static counter</Text>
      <Text id="counter-value">{`Count: ${count}`}</Text>
      <Button id="increment" onTap={() => setCount(value => value + 1)}>Increment</Button>
    </View>
  )
}
