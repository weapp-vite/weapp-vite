function observe(value: number) {
  // eslint-disable-next-line no-console -- 复现 Issue #1496 的 WXS view-layer 日志。
  console.log('wxs-wrote')
  return `observer=${value}`
}

module.exports = { observe }
