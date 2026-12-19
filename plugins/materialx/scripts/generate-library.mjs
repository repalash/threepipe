/**
 * Generates `src/library/mxLibraryData.ts` from a MaterialX checkout (default `.repos/MaterialX` in the repository root,
 * or the path in the first argument): the node definitions, the nodegraph implementations and the `genglsl`
 * implementations with their GLSL sources, from `libraries/stdlib`, `cmlib`, `pbrlib` and `bxdf`.
 *
 * Kept: every nodedef (with typedefs and geompropdefs), the nodegraphs that implement a nodedef whose output is a value
 * (not a closure or a shader: those are built from pbrlib BSDFs, which this plugin maps onto three's physical material
 * instead), the genglsl implementations of those nodedefs and the GLSL files they use (with their includes).
 * Taken out: comments, `doc` and the UI attributes (`uiname`, `uimin`, ...), positions.
 *
 * Run with `npm run generate:library` in plugins/materialx (clone MaterialX first, see PLAN.md).
 */
import fs from 'node:fs'
import path from 'node:path'
import {parseXml} from '../src/xml.ts'

const here = import.meta.dirname
const repoRoot = path.resolve(here, '../../..')
const mxRoot = path.resolve(process.argv[2] || path.join(repoRoot, '.repos/MaterialX'))
const libRoot = path.join(mxRoot, 'libraries')
const out = path.resolve(here, '../src/library/mxLibraryData.ts')

if (!fs.existsSync(libRoot)) {
    console.error(`MaterialX libraries not found at ${libRoot}. Clone https://github.com/AcademySoftwareFoundation/MaterialX there (see PLAN.md).`)
    process.exit(1)
}

const read = (rel) => fs.readFileSync(path.join(libRoot, rel), 'utf8')
const doc = (rel) => parseXml(read(rel))

const droppedAttrs = new Set(['doc', 'uiname', 'uifolder', 'uimin', 'uimax', 'uisoftmin', 'uisoftmax', 'uistep', 'uiadvanced', 'xpos', 'ypos', 'hint'])
const closureTypes = new Set(['BSDF', 'EDF', 'VDF', 'surfaceshader', 'volumeshader', 'displacementshader', 'lightshader', 'material'])

/** compact form: [tag, attrs, children?] */
function compact(el) {
    const attrs = {}
    for (const [k, v] of Object.entries(el.attrs)) if (!droppedAttrs.has(k)) attrs[k] = v
    const children = el.children.map(compact)
    return children.length ? [el.tag, attrs, children] : [el.tag, attrs]
}

const defFiles = ['stdlib/stdlib_defs.mtlx', 'cmlib/cmlib_defs.mtlx', 'pbrlib/pbrlib_defs.mtlx',
    'bxdf/standard_surface.mtlx', 'bxdf/open_pbr_surface.mtlx', 'bxdf/gltf_pbr.mtlx', 'bxdf/usd_preview_surface.mtlx']
const ngFiles = ['stdlib/stdlib_ng.mtlx', 'cmlib/cmlib_ng.mtlx', 'pbrlib/pbrlib_ng.mtlx', ...defFiles.filter(f => f.startsWith('bxdf/'))]
const implFiles = ['stdlib/genglsl/stdlib_genglsl_impl.mtlx', 'pbrlib/genglsl/pbrlib_genglsl_impl.mtlx']

const elements = []
const nodedefOutputs = new Map() // nodedef name -> output types
const seen = new Set()
for (const f of defFiles) {
    for (const el of doc(f).children) {
        if (!['nodedef', 'typedef', 'geompropdef'].includes(el.tag)) continue
        const key = el.tag + ':' + el.attrs.name
        if (seen.has(key)) continue
        seen.add(key)
        if (el.tag === 'nodedef') {
            const outs = el.children.filter(c => c.tag === 'output').map(c => c.attrs.type)
            nodedefOutputs.set(el.attrs.name, outs.length ? outs : [el.attrs.type])
        }
        elements.push(compact(el))
    }
}
const isValueNodedef = (nd) => (nodedefOutputs.get(nd) || []).every(t => t && !closureTypes.has(t))

let graphs = 0
for (const f of ngFiles) {
    for (const el of doc(f).children) {
        if (el.tag !== 'nodegraph' || !el.attrs.nodedef || !isValueNodedef(el.attrs.nodedef)) continue
        if (seen.has('nodegraph:' + el.attrs.name)) continue
        seen.add('nodegraph:' + el.attrs.name)
        elements.push(compact(el))
        graphs++
    }
}

const glsl = {}
function addGlsl(rel) {
    rel = path.posix.normalize(rel)
    if (glsl[rel] !== undefined) return rel
    const src = read(rel)
    glsl[rel] = src
    const dir = path.posix.dirname(rel)
    for (const m of src.matchAll(/^\s*#include\s+"([^"]+)"/gm)) {
        const inc = m[1]
        if (inc.includes('$fileTransformUv')) {
            addGlsl(path.posix.join(dir, inc.replace('$fileTransformUv', 'mx_transform_uv.glsl')))
            addGlsl(path.posix.join(dir, inc.replace('$fileTransformUv', 'mx_transform_uv_vflip.glsl')))
        } else addGlsl(path.posix.join(dir, inc))
    }
    return rel
}

// emitted before the node code by GlslShaderGenerator::emitPixelStage (not included by the node files)
addGlsl('stdlib/genglsl/lib/mx_math.glsl')
// emitSpecularEnvironment with SPECULAR_ENVIRONMENT_NONE: the environment functions the pbrlib files call (lighting is
// done by three.js, the value nodes of pbrlib only need them to compile)
addGlsl('pbrlib/genglsl/lib/mx_environment_none.glsl')

let impls = 0
for (const f of implFiles) {
    const dir = path.posix.dirname(f)
    for (const el of doc(f).children) {
        if (el.tag !== 'implementation' || !el.attrs.nodedef || !isValueNodedef(el.attrs.nodedef)) continue
        const c = compact(el)
        if (el.attrs.file) c[1].file = addGlsl(path.posix.join(dir, el.attrs.file)) // library relative
        elements.push(c)
        impls++
    }
}

const version = (read('stdlib/stdlib_defs.mtlx').match(/<materialx\s+version="([^"]+)"/) || [])[1] || ''
let mxVersion = version
try {
    const changelog = fs.readFileSync(path.join(mxRoot, 'CHANGELOG.md'), 'utf8')
    mxVersion = (changelog.match(/## \[(\d+\.\d+\.\d+)\]/) || [])[1] || version
} catch { /* no changelog in a sparse checkout */ }

const header = `/* eslint-disable */
// Generated by plugins/materialx/scripts/generate-library.mjs from MaterialX ${mxVersion} (libraries/stdlib, cmlib, pbrlib, bxdf). Do not edit.
// MaterialX: Copyright Contributors to the MaterialX Project, SPDX-License-Identifier: Apache-2.0
// https://github.com/AcademySoftwareFoundation/MaterialX
`

/** A JavaScript string literal in single quotes (JSON has many double quotes, these need no escape) */
function singleQuoted(text) {
    return "'" + text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + "'"
}

const body = `${header}
/** A library element in compact form: tag, attributes, children */
export type MxLibraryElement = [string, Record<string, string>, MxLibraryElement[]?]

/** The MaterialX release the library comes from */
export const mxLibraryRelease = ${JSON.stringify(mxVersion)}

/** The document version of the library */
export const mxLibraryVersion = ${JSON.stringify(version)}

/**
 * The nodedefs, typedefs, geompropdefs, nodegraph implementations and genglsl implementations.
 * A JSON string: an array literal this large is a type TypeScript can not represent (TS2590), and JSON parses faster.
 */
export const mxLibraryElements: MxLibraryElement[] = JSON.parse(${singleQuoted(JSON.stringify(elements))})

/** The GLSL sources of the genglsl implementations, by path in \`libraries/\` */
export const mxLibraryGlsl: Record<string, string> = ${JSON.stringify(glsl, null, 0)}
`
fs.mkdirSync(path.dirname(out), {recursive: true})
fs.writeFileSync(out, body)
console.log(`${path.relative(repoRoot, out)}: MaterialX ${mxVersion}, ${nodedefOutputs.size} nodedefs, ${graphs} nodegraphs, ${impls} genglsl implementations, ${Object.keys(glsl).length} GLSL files, ${(body.length / 1024).toFixed(0)} KB`)
