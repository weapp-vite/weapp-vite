import { Button, Text, View } from '@weapp-vite/react'
import { useState } from 'react'

function ListRow({ number }: { number: number }) {
  return <Text id={`row-${number}`} className="list-row">{`Row ${number}`}</Text>
}

export function ListPage() {
  const [rows, setRows] = useState([1])
  return (
    <View id="list-page">
      <Text id="list-heading">Dynamic list</Text>
      {rows.map(number => <ListRow key={number} number={number} />)}
      <Button id="append" onTap={() => setRows(previous => [...previous, previous.length + 1])}>Append</Button>
    </View>
  )
}
