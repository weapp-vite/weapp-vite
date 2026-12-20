import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRouter, parseQuery, stringifyQuery } from '@/router'
import { clearActiveRouter } from '@/router/instance'

beforeEach(() => {
  vi.stubGlobal('wx', {
    switchTab: vi.fn(),
    reLaunch: vi.fn(),
    redirectTo: vi.fn(),
    navigateTo: vi.fn(),
    navigateBack: vi.fn(),
  })
})

afterEach(() => {
  clearActiveRouter()
  vi.unstubAllGlobals()
})

it('keeps prototype names as data and ignores inherited query fields', () => {
  const search = '__proto__&__proto__=&constructor=x&toString=y&hasOwnProperty=z'
  const query = parseQuery(search)
  expect(Object.getPrototypeOf(query)).toBeNull()
  expect(Object.getOwnPropertyDescriptor(query, '__proto__')?.value).toEqual([null, ''])
  expect(stringifyQuery(Object.assign(Object.create({ ignored: true }), { q: '' }))).toBe('q=')
  expect(stringifyQuery(query)).toBe(search)
})

it('round trips named field parsers through the classic URL codec', () => {
  const router = createRouter({
    routes: [{ name: 'item', path: '/item/:id' }, { name: 'plain', path: '/plain' }],
    routeParsers: {
      item: {
        params: { id: { required: true, get: value => Number(value?.slice(1)), set: (id: number) => `i${id}` } },
        query: {
          flag: { get: value => value, set: String },
          tags: { format: 'array', get: values => values.map(Number), set: (tags: number[]) => tags.map(String) },
        },
      },
    },
  })
  const result = router.resolve({ name: 'item', params: { id: 7 }, query: { tags: [2, 4], flag: null } })
  expect(result.fullPath).toBe('/item/i7?tags=2&tags=4&flag')
  expect(router.resolve(result.fullPath)).toMatchObject({ params: { id: 7 }, query: { tags: [2, 4], flag: null } })
  expect(router.resolve('/item/i7?flag&flag=').query).toEqual({ flag: '', tags: [] })
  expect(router.resolve('/plain?flag&flag=').query).toEqual({ flag: [null, ''] })
})

it('applies missing, nullish and thrown query fallbacks without swallowing required errors', () => {
  const error = new Error('invalid')
  function get(value: string | null) {
    if (value === 'bad') {
      throw error
    }
    return value === 'skip' ? undefined : value
  }
  const router = createRouter({
    routes: [{ name: 'list', path: '/list' }],
    routeParsers: {
      list: {
        query: {
          key: { get, set: String, required: true },
          page: { get, set: String, default: () => 'first' },
          extra: { get, set: String },
          ids: { format: 'array', get: values => values.map(get), set: (ids: string[]) => ids },
        },
      },
    },
  })
  for (const suffix of ['', '&page', '&page=skip', '&page=bad']) {
    const query = router.resolve(`/list?key=${suffix}&extra=bad&ids=bad`).query
    expect(Object.getPrototypeOf(query)).toBeNull()
    expect({ ...query }).toStrictEqual({ key: '', page: 'first', extra: undefined, ids: [] })
  }
  for (const suffix of ['', '?key', '?key=skip']) {
    expect(() => router.resolve(`/list${suffix}`)).toThrow('list.query.key')
  }
  expect(() => router.resolve('/list?key=bad')).toThrow(error)
})

it('uses array defaults before parsing missing values and propagates failed empty retries', () => {
  const error = new Error('cannot parse')
  const get = vi.fn(() => {
    throw error
  })
  const router = createRouter({
    routes: [{ name: 'list', path: '/list' }, { name: 'strict', path: '/strict' }],
    routeParsers: {
      list: { query: { ids: { format: 'array', get, set: (ids: string[]) => ids, default: () => ['all'] } } },
      strict: { query: { ids: { format: 'array', get, set: (ids: string[]) => ids } } },
    },
  })
  expect(router.resolve('/list').query.ids).toEqual(['all'])
  expect(get).not.toHaveBeenCalled()
  expect(router.resolve('/list?ids=x').query.ids).toEqual(['all'])
  expect(() => router.resolve('/strict?ids=x')).toThrow(error)
  expect(get).toHaveBeenLastCalledWith([])
})

it('rejects incomplete parsers before resolving a location', () => {
  // @ts-expect-error 模拟未加载的解析器。
  expect(() => createRouter({ routeParsers: { item: { query: { id: undefined } } } })).toThrow('item.query.id')
})
