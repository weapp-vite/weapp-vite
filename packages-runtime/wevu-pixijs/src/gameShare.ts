/** 微信原生转发卡片字段；异步结果保留微信的默认卡片与超时规则。 */
export interface MiniGameNativeShareCard {
  title?: string
  imageUrl?: string
  imageUrlId?: string
  query?: string
  toCurrentGroup?: boolean
  path?: string
  promise?: Promise<Omit<MiniGameNativeShareCard, 'promise'>>
}

/** query 可直接使用微信原始字符串，也可以用键值对象。 */
export interface MiniGameShareCard extends Omit<MiniGameNativeShareCard, 'query'> {
  query?: string | Readonly<Record<string, boolean | number | string | undefined>>
}

type ShareListener = () => MiniGameNativeShareCard

export interface MiniGameShareHost {
  onShareAppMessage?: (callback: ShareListener) => void
  offShareAppMessage?: (callback: ShareListener) => void
}

function encodeQueryPart(value: string | number | boolean): string {
  try {
    return encodeURIComponent(value)
  }
  catch (error) {
    if (!(error instanceof URIError) || typeof value !== 'string') {
      throw error
    }
    // 字符串截断可能留下半个代理对，保留其他可编码字符。
    return encodeURIComponent(value.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'))
  }
}

function nativeCard(card: MiniGameShareCard): MiniGameNativeShareCard {
  const { query } = card
  if (query === undefined || typeof query === 'string') {
    return card as MiniGameNativeShareCard
  }
  let encoded = ''
  for (const key in query) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      const value = query[key]
      if (value !== undefined) {
        encoded += `${encoded ? '&' : ''}${encodeQueryPart(key)}=${encodeQueryPart(value)}`
      }
    }
  }
  return { ...card, query: encoded || undefined }
}

const networkCover = /^https?:\/\/(?:\[[\da-f:.]+\]|[^:/?#@\\\s[\]]+)(?::\d+)?(?:[/?#]|$)/i

/** 只向原生菜单提供已确认可移植的字段，不透传微信专有参数。 */
export function bindPortableGameShare(host: MiniGameShareHost, { requireImage = false } = {}): MiniGameShareHost | undefined {
  const { onShareAppMessage, offShareAppMessage } = host
  if (!onShareAppMessage || !offShareAppMessage) {
    return
  }
  let listener: ShareListener | undefined
  return {
    onShareAppMessage(read) {
      const nativeListener: ShareListener = () => {
        const { title, imageUrl, query } = read()
        const image = imageUrl && networkCover.test(imageUrl) ? imageUrl : undefined
        if (requireImage && !image) {
          return {}
        }
        return {
          ...(title !== undefined && { title }),
          ...(image !== undefined && { imageUrl: image }),
          ...(query !== undefined && { query }),
        }
      }
      listener = nativeListener
      onShareAppMessage.call(host, nativeListener)
    },
    offShareAppMessage() {
      const nativeListener = listener
      listener = undefined
      if (nativeListener) {
        offShareAppMessage.call(host, nativeListener)
      }
    },
  }
}

export function createGameShare(host: MiniGameShareHost, readCard: () => MiniGameShareCard | undefined) {
  const { onShareAppMessage, offShareAppMessage } = host
  if (!onShareAppMessage || !offShareAppMessage) {
    return
  }
  let attached = false
  const onShare: ShareListener = () => {
    const card = readCard()
    return card ? nativeCard(card) : {}
  }
  return {
    attach() {
      attached = true
      onShareAppMessage.call(host, onShare)
    },
    detach() {
      if (attached) {
        attached = false
        offShareAppMessage.call(host, onShare)
      }
    },
  }
}
