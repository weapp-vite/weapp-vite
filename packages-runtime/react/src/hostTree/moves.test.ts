import { expect, it, vi } from 'vitest'
import { HostElement, HostRoot } from '.'

it.each(['siblings', 'from-root', 'to-root'] as const)('publishes both sides of a host move: %s', async (target) => {
  const setData = vi.fn()
  const root = new HostRoot({ setData })
  const make = (id: string) => new HostElement(root, id, 'view', { id })
  const from = make('from')
  const to = make('to')
  const row = make('row')
  root.append(from)
  root.append(to)
  if (target === 'from-root') {
    root.append(row)
  }
  else {
    from.append(row)
  }
  await Promise.resolve()
  setData.mockClear()

  if (target === 'to-root') {
    root.insertBefore(row, to)
  }
  else {
    to.append(row)
  }
  await Promise.resolve()

  const patch = {
    'siblings': { 'root.cn[0].cn': [], 'root.cn[1].cn': [row.serialize()] },
    'from-root': { 'root.cn': [from.serialize(), to.serialize()] },
    'to-root': { 'root.cn': [from.serialize(), row.serialize(), to.serialize()] },
  }
  expect(setData.mock.calls).toEqual([[patch[target]]])
})

it('preserves nested and root updates in an append-only custom-tree batch', async () => {
  const setData = vi.fn()
  const root = new HostRoot({ setData })
  const group = new HostElement(root, 'group', 'view', {})
  root.append(group)
  await Promise.resolve()
  setData.mockClear()

  const image = new HostElement(root, 'image', 'image', { src: 'icon.png' })
  const sibling = new HostElement(root, 'sibling', 'view', {})
  group.append(image)
  root.append(sibling)
  await Promise.resolve()

  expect(setData.mock.calls).toEqual([[{
    'root.cn[0].cn': [image.serialize()],
    'root.cn': [group.serialize(), sibling.serialize()],
  }]])
})
