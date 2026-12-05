import { expect, it, vi } from 'vitest'
import { HostElement, HostRoot } from '.'

it.each(['siblings', 'root'] as const)('publishes both sides of a host move to %s', async (target) => {
  const setData = vi.fn()
  const root = new HostRoot({ setData })
  const make = (id: string) => new HostElement(root, id, 'view', { id })
  const from = make('from')
  const to = make('to')
  const row = make('row')
  root.append(from)
  root.append(to)
  from.append(row)
  await Promise.resolve()
  setData.mockClear()

  if (target === 'root') {
    root.insertBefore(row, to)
  }
  else {
    to.append(row)
  }
  await Promise.resolve()

  expect(setData.mock.calls).toEqual(target === 'root'
    ? [[{ 'root.cn': [from.serialize(), row.serialize(), to.serialize()] }]]
    : [[{ 'root.cn[0].cn': [], 'root.cn[1].cn': [row.serialize()] }]])
})
