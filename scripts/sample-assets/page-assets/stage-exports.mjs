// Stages the code-built models' exports (export-peaks, export-soma: their exports.json) as an a/ folder each, so their
// rows have their final URLs: <out>/a/<id>/<name>.glb, the a/ URL written back into exports.json (`url`). Then
// `npm run assets -- upload --out <out> --apply --folders-only` uploads them, and the page-assets lists link them
// (`npm run assets -- page-assets --exports <exports.json>`).
//
//   npm run assets -- stage-exports --index <exports.json> --out <dir>
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {stageFolder} from '../a-folders.mjs'

const {values: args} = parseArgs({options: {index: {type: 'string'}, out: {type: 'string'}}})
if (!args.index || !args.out) throw new Error('--index <exports.json> and --out <dir> are needed')
const exports = JSON.parse(fs.readFileSync(args.index, 'utf8'))
for (const e of exports) {
    const file = path.resolve(path.dirname(args.index), e.file)
    const staged = stageFolder(args.out, [{path: path.basename(file), from: file}])
    e.url = staged.url(path.basename(file))
    console.log(`${e.name}: ${e.url}`)
}
fs.writeFileSync(args.index, JSON.stringify(exports, null, 1) + '\n')
