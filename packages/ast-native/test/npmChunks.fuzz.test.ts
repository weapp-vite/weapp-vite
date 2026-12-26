import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseJsLike, traverse } from '../../ast/src/babel'
import { platformApiIdentifiers } from '../../ast/src/operations/platformApi'
import { analyzeNpmChunksNative } from '../index.js'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 100)

const pkgNameArb = fc.constantFrom('pkg', 'lodash-es', '@scope/util', './miniprogram_npm/pkg/index', '中文-😀')
const platformIdArb = fc.constantFrom('wx', 'my', 'tt', 'swan', 'jd', 'qq')

const chunkStmtArb = fc.oneof(
  pkgNameArb.map(pkg => `{ const dep = require(${JSON.stringify(pkg)}); void dep; }`),
  pkgNameArb.map(pkg => `require(${JSON.stringify(pkg)});`),
  platformIdArb.map(api => `${api}.request();`),
  platformIdArb.map(api => `${api}?.getStorage();`),
  platformIdArb.map(api => `${api}['showToast']();`),
  fc.tuple(platformIdArb, pkgNameArb).map(
    ([api, pkg]) => `(function shadow_${api}(require, ${api}) { require(${JSON.stringify(pkg)}); ${api}.request(); })();`,
  ),
  platformIdArb.map(api => `{ let ${api}; ${api}.request(); }`),
  fc.constant('void "😀中文";'),
  fc.constant('{ const d = require("pkg"); const a = d; __toESM(a, 1); }'),
)

const npmChunkCodeArb = fc.record({
  stmts: fc.array(chunkStmtArb, { minLength: 1, maxLength: 6 }),
  useCrlf: fc.boolean(),
}).map(({ stmts, useCrlf }) => stmts.join(useCrlf ? '\r\n' : '\n'))

function analyzeValidChunk(code: string) {
  const [native] = analyzeNpmChunksNative([{ code, filename: 'chunk.js' }])
  if (!native) {
    throw new Error('Expected a native analysis result for a valid npm chunk')
  }
  return native
}

function collectBabelNpmChunkFacts(code: string) {
  const requires: Array<{ start: number, end: number, importee: string }> = []
  const platformApiRanges: Array<{ start: number, end: number }> = []
  traverse(parseJsLike(code), {
    CallExpression(path) {
      const node = path.node
      if (node.callee.type !== 'Identifier' || node.callee.name !== 'require' || path.scope.hasBinding('require')) {
        return
      }
      const argument = node.arguments[0]
      if (argument?.type === 'StringLiteral') {
        requires.push({ start: argument.start!, end: argument.end!, importee: argument.value })
      }
    },
    'MemberExpression|OptionalMemberExpression': function (path) {
      const object = (path.node as { object: { type: string, name: string, start: number, end: number } }).object
      if (object.type === 'Identifier' && platformApiIdentifiers.has(object.name as never) && !path.scope.hasBinding(object.name)) {
        platformApiRanges.push({ start: object.start, end: object.end })
      }
    },
  })
  return { requires, platformApiRanges }
}

describe('ast-native npmChunks differential fuzzing', () => {
  it('matches scope-aware Babel require literals and platformApi ranges', async () => {
    await fc.assert(
      fc.property(npmChunkCodeArb, (code) => {
        const native = analyzeValidChunk(code)
        const expected = collectBabelNpmChunkFacts(code)
        expect(native.requires).toEqual(expected.requires)
        expect(native.platformApiRanges).toEqual(expected.platformApiRanges)
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('preserves valid neighbors when batch contains malformed syntax or lone surrogates', async () => {
    await fc.assert(
      fc.property(
        npmChunkCodeArb,
        fc.constantFrom('const =', 'require(\'\\uD800\')', '\uD800', 'function ('),
        (validCode, badCode) => {
          const expected = analyzeValidChunk(validCode)
          const results = analyzeNpmChunksNative([
            { code: validCode, filename: 'a.js' },
            { code: badCode, filename: 'bad.js' },
            { code: validCode, filename: 'b.js' },
          ])
          expect(results).toHaveLength(3)
          expect(results[1]).toBeNull()
          expect(results[0]).toEqual(expected)
          expect(results[2]).toEqual(expected)
        },
      ),
      { seed: PBT_SEED + 1, numRuns: Math.min(PBT_RUNS, 50) },
    )
  })
})
