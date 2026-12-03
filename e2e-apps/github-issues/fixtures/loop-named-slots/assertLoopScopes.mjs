import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { DomUtils, parseDocument } from 'htmlparser2'

/** @param {string} dist 小程序构建产物目录 */
export async function assertLoopScopes(dist) {
  for (const [file, attribute] of [
    ['pages/slots/index.wxml', 'slot'],
    ['components/slotList/index.wxml', 'name'],
  ]) {
    const document = parseDocument(await readFile(path.join(dist, file), 'utf8'), { xmlMode: true })
    const matches = DomUtils.findAll(node => attribute === 'slot' ? 'slot' in node.attribs : node.name === 'slot', document.children)
    assert.equal(matches.length, 1, `Expected one dynamic ${attribute} in ${file}`)
    const element = matches[0]
    const binding = element.attribs[attribute]?.trim().match(/^\{\{\s*([\w$]+)\s*\}\}$/)?.[1]
    assert.ok(binding, `Expected a loop item binding for ${attribute} in ${file}`)
    // 一个相邻的循环（或重复整个宿主）不能给插槽声明引入局部变量。
    let loop = element
    while (!loop.attribs['wx:for']) {
      const parent = loop.parent
      assert.ok(parent && 'attribs' in parent && parent.name !== 'slot-list', `No enclosing loop for ${attribute}="${binding}" in ${file}`)
      loop = parent
    }
    assert.equal(loop.attribs['wx:for-item'] ?? 'item', binding, `Unbound ${attribute} in ${file}`)
    assert.equal(loop.attribs['wx:key'], '*this', `Expected the string item as the key in ${file}`)
  }
}
