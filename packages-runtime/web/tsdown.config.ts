import MagicString from 'magic-string'
import { parseAndWalk } from 'oxc-walker'
import postcss from 'postcss'
import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'index': './src/index.ts',
    'elements': './src/elements.ts',
    'runtime/index': './src/runtime/index.ts',
    'plugin': './src/plugin.ts',
  },
  dts: true,
  clean: true,
  deps: {
    onlyBundle: false,
    resolveDepSubpath: true,
  },
  format: ['esm'],
  // 合并冗余分支，保留发布模块的标识符与可读排版。
  minify: {
    compress: true,
    mangle: false,
    codegen: { removeWhitespace: false },
  },
  plugins: [{
    name: 'web:compact-host-styles',
    transform: {
      filter: { id: /[/\\]src[/\\]runtime[/\\]/, code: /_STYLE\s*=|style\.textContent\s*=/ },
      handler(code, id) {
        // 只移除内置静态样式的排版空白，不重写声明值、选择器、运行期插值或用户模板。
        const output = new MagicString(code)
        parseAndWalk(code, id, (literal, parent) => {
          if (literal.type !== 'TemplateLiteral' || literal.expressions.length) {
            return
          }
          const constant = parent?.type === 'VariableDeclarator' && parent.id.type === 'Identifier' && parent.id.name.endsWith('_STYLE')
          const assignment = parent?.type === 'AssignmentExpression' && parent.right === literal && parent.left.type === 'MemberExpression'
            && parent.left.object.type === 'Identifier' && parent.left.object.name === 'style'
            && !parent.left.computed && parent.left.property.name === 'textContent'
          if (!constant && !assignment) {
            return
          }
          const sheet = postcss.parse(literal.quasis[0]!.value.cooked!)
          sheet.walk((node) => {
            node.raws.before = ''
            if (node.type === 'decl' && !node.prop.startsWith('--')) {
              node.raws.between = ':'
            }
            if (node.type === 'rule' || node.type === 'atrule') {
              node.raws.between = ''
              node.raws.after = ''
            }
          })
          output.overwrite(literal.start, literal.end, JSON.stringify(sheet.toString().trim()))
        })
        if (output.hasChanged()) {
          return { code: output.toString(), map: output.generateMap({ hires: true }) }
        }
      },
    },
  }],
  sourcemap: true,
  hash: false,
  unbundle: true,
  shims: false,
  tsconfig: './tsconfig.build.json',
  outExtensions() {
    return {
      js: '.mjs',
    }
  },
  env: {
    NODE_ENV: 'production',
  },
  target: 'node20',
  failOnWarn: false,
})
