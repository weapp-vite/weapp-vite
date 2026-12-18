export default {
  pages: [
    'pages/index/index',
    'pages/worker/index',
  ],
  subPackages: [
    {
      root: 'packageA',
      pages: ['pages/foo', 'pages/lazy-vendor', 'pages/direct-vendor'],
    },
    {
      root: 'packageB',
      pages: ['pages/bar'],
    },
  ],
  workers: 'workers',
}
