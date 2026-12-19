declare module '*.vue' {
  // eslint-disable-next-line wevu/no-risky-api
  import type { DefineComponent } from 'vue'

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}
