import { resolveHostElementBase } from '../../hostElement'
import { resolveContainingShadowRoot } from '../helpers'
import { ensureNativeComponentStyle } from '../style'

const BaseElement = resolveHostElementBase()

export class WeappSwiperItem extends BaseElement {
  connectedCallback() {
    ensureNativeComponentStyle(resolveContainingShadowRoot(this))
  }
}
