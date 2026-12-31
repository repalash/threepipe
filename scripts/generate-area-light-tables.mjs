// Writes src/core/light/areaLightTables.data.ts: the tables for the highlights of area lights, from three.js's
// RectAreaLightTexturesLib. A file of its own, with no imports, for two reasons: a chunk that imports three.js makes the
// bundler move three.js out of dist/index.mjs into a chunk that every page loads, and half floats in base64 are smaller
// than three.js's list of numbers. Run it again when three.js changes its tables (a unit test compares them).
// Usage: npm run generate:area-light-tables

import fs from 'node:fs'
import path from 'node:path'
import {DataUtils} from 'three'
import {RectAreaLightTexturesLib as lib} from 'three/examples/jsm/lights/RectAreaLightTexturesLib.js'

lib.init()
const encode = texture => {
    const half = Uint16Array.from(texture.image.data, DataUtils.toHalfFloat)
    // all x, then all y, z and w, first the low bytes: that packs better
    const n = half.length / 4, bytes = new Uint8Array(half.length * 2)
    half.forEach((v, i) => {
        const at = i % 4 * n + Math.floor(i / 4)
        bytes[at] = v & 255
        bytes[half.length + at] = v >> 8
    })
    return Buffer.from(bytes).toString('base64')
}

const file = path.resolve(import.meta.dirname, '../src/core/light/areaLightTables.data.ts')
fs.writeFileSync(file, `/* eslint-disable max-len */
// Written by scripts/generate-area-light-tables.mjs, do not edit.
// Fit of linearly transformed cosines to GGX, from three.js (MIT, three.js authors), which has it from
// https://github.com/selfshadow/ltc_code by Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt.
// Two tables of 64 x 64 texels with 4 half floats: the bytes of all x, y, z and w one after the other, first the low bytes.
export const areaLightTables: [string, string] = [
    '${encode(lib.LTC_FLOAT_1)}',
    '${encode(lib.LTC_FLOAT_2)}',
]
`)
console.log(`${path.relative(process.cwd(), file)}: ${fs.statSync(file).size} bytes`)
