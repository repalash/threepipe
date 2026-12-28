/**
 * Camera framing against Blender: `blender/camera-cases-5.3.json` (from `blender/gen-camera-cases.py`) holds, per
 * case, a camera's settings, the render size, and the four corners of the frame Blender renders
 * (`Camera.view_frame`, sensor fit and lens shift applied). The imported camera's projection must put each corner on
 * a corner of the view: normalized device coordinates (±1, ±1).
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import * as THREE from 'three'
import {createCamera} from '../src/loader/camera'
import {createCtx} from '../src/loader/ctx'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'blender', 'camera-cases-5.3.json')
const {blender, cases} = JSON.parse(readFileSync(FIXTURE, 'utf8')) as
    {blender: string, cases: {res: number[], aspect: number, data: any, frame: number[][]}[]}

const FIT = ['auto', 'horizontal', 'vertical']

describe(`cameras frame as Blender ${blender} renders them`, () => {
    for (const c of cases) {
        const d = c.data
        it(`${d.type ? 'ortho' : 'persp'} ${FIT[d.sensor_fit]} fit, ${c.res.join('x')}, shift ${d.shiftx}, ${d.shifty}`, () => {
            const camera = createCamera({data: d}, createCtx(THREE) as any, c.aspect) as THREE.PerspectiveCamera
            camera.updateMatrixWorld()
            const ndc = c.frame.map(p => new THREE.Vector3(...p).applyMatrix4(camera.projectionMatrix))
            for (const p of ndc) {
                expect(Math.abs(Math.abs(p.x) - 1)).toBeLessThan(1e-4)
                expect(Math.abs(Math.abs(p.y) - 1)).toBeLessThan(1e-4)
            }
            // the four corners are the four different corners of the view
            expect(new Set(ndc.map(p => `${Math.sign(p.x)},${Math.sign(p.y)}`)).size).toBe(4)
        })
    }
})
