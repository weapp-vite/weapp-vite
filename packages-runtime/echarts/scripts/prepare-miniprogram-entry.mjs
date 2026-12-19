import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const miniprogramRoot = path.resolve(new URL('../dist/miniprogram/', import.meta.url).pathname)
const entry = path.join(miniprogramRoot, 'echarts', 'index')

await copyFile(`${entry}.js`, `${entry}.cjs`)
await writeFile(path.join(miniprogramRoot, 'package.json'), '{\n  "type": "commonjs"\n}\n')
