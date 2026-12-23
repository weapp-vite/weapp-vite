import { Buffer } from 'node:buffer'

type Send = (method: string, params: Record<string, unknown>, options: { timeout: number }) => Promise<unknown>

interface CurrentPagePayload {
  pageId?: unknown
}

interface PageElement {
  elementId?: unknown
  tagName?: unknown
}

interface PageElementsPayload {
  elements?: unknown
}

const INSTALL_TIMEOUT = 6_000
const REQUEST_TIMEOUT = 500
const ATTEMPT_PAUSE = 100
const CONSOLE_BRIDGE = [
  '(function(){',
  'if(window.__automatorConsoleBridge)return;',
  'window.__automatorConsoleBridge=1;',
  'var methods=["log","info","warn","error","debug"];var sending=false;',
  'for(var i=0;i<methods.length;i++){',
  'var method=methods[i],original=console[method];',
  'if(typeof original!=="function")continue;',
  'console[method]=(function(method,original){return function(){',
  'if(!sending){sending=true;try{WeixinJSBridge.publish("sendAutoMessage",{',
  'method:"App.logAdded",params:{type:method,args:Array.prototype.slice.call(arguments),source:"webview"}',
  '})}catch(error){}finally{sending=false}}',
  'return original.apply(console,arguments)',
  '}})(method,original)}',
  '})()',
].join('')

/** 将当前 page-frame 的 console 输出转发到 automator 的 App.logAdded 流。 */
export class ViewLayerConsoleBridge {
  private installing?: Promise<boolean>
  private installedPageId?: number

  constructor(private readonly send: Send) {}

  async install(timeout = INSTALL_TIMEOUT, force = false): Promise<boolean> {
    if (this.installing) {
      const installed = await this.installing
      return force ? await this.install(timeout, true) : installed
    }
    const task = this.installCurrentFrame(timeout, force)
    this.installing = task.finally(() => {
      this.installing = undefined
    })
    return await this.installing
  }

  private async installCurrentFrame(timeout: number, force: boolean) {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const remaining = deadline - Date.now()
      try {
        const page = await this.send('App.getCurrentPage', {}, {
          timeout: Math.min(REQUEST_TIMEOUT, remaining),
        }) as CurrentPagePayload | null | undefined
        if (typeof page?.pageId !== 'number') {
          await this.pause(deadline)
          continue
        }
        const pageId = page.pageId
        if (!force && this.installedPageId === pageId) {
          return true
        }
        const response = await this.send('Page.getElements', {
          pageId,
          selector: 'view:empty',
        }, {
          timeout: Math.min(REQUEST_TIMEOUT, deadline - Date.now()),
        }) as PageElementsPayload | null | undefined
        if (!Array.isArray(response?.elements)) {
          return false
        }
        const target = response.elements.find((element): element is PageElement => {
          if (element === null || typeof element !== 'object') {
            return false
          }
          const candidate = element as PageElement
          return typeof candidate.elementId === 'string' && candidate.tagName === 'view'
        })
        if (!target || typeof target.elementId !== 'string') {
          await this.pause(deadline)
          continue
        }
        const encoded = Buffer.from(CONSOLE_BRIDGE, 'utf8').toString('base64')
        const html = `<img src="x" style="display:none" onerror="try{eval(atob('${encoded}'))}finally{this.parentNode.innerHTML=''}">`
        await this.send('Element.callFunction', {
          pageId,
          elementId: target.elementId,
          functionName: 'constructor.assign',
          args: [{ innerHTML: html }],
        }, {
          timeout: Math.min(1_000, deadline - Date.now()),
        })
        this.installedPageId = pageId
        return true
      }
      catch {
        if (Date.now() >= deadline) {
          return false
        }
        await this.pause(deadline)
      }
    }
    return false
  }

  private async pause(deadline: number) {
    const remaining = deadline - Date.now()
    if (remaining > 0) {
      await new Promise<void>(resolve => setTimeout(resolve, Math.min(ATTEMPT_PAUSE, remaining)))
    }
  }
}
