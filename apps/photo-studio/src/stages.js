import {finish} from './materials.js'
import * as T from 'threepipe'
// Modular triangular truss lengths and flight cases for the wider set view.
// Tubing uses a single instanced draw, independent of the number of bays.
export function stageHardware() {
    const frame = new T.Group(),
        struts = [],
        v = (...p) => new T.Vector3(...p)
    const rail = (a, b, r = 0.008) => struts.push({a, b, r})
    function truss(origin, dir, width, count) {
        const side = dir.y === 1 ? v(1, 0, 0) : v(-dir.z, 0, dir.x),
            up = dir.y === 1 ? v(0, 0, 1) : v(0, 1, 0)
        const point = (i, j) =>
            origin
                .clone()
                .addScaledVector(dir, (width * i) / count)
                .addScaledVector(side, 0.048 * Math.cos(j * 2.0944))
                .addScaledVector(up, 0.048 * Math.sin(j * 2.0944))
        for (let j = 0; j < 3; j++) {
            rail(point(0, j), point(count, j), 0.006)
            for (let i = 0; i < count; i++) {
                rail(point(i, j), point(i + 1, j + 1), 0.003)
                if (i % 3 === 0) rail(point(i, j), point(i, j + 1), 0.003)
            }
        }
    }
    for (const z of [-2.35, 1.6]) {
        truss(v(-3.76, 1.19, z), v(1, 0, 0), 7.52, 32)
        for (const x of [-3.76, 3.76]) truss(v(x, 0, z), v(0, 1, 0), 1.19, 13)
    }
    for (const x of [-3.76, -1.8, 1.8, 3.76]) truss(v(x, 1.19, -2.35), v(0, 0, 1), 3.95, 18)
    const alloy = new T.MeshStandardMaterial({color: 0x98918c, metalness: 0.89, roughness: 0.32})
    finish(alloy, 'aluminium', 3.2)
    const tubes = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 8), alloy, struts.length)
    const y = v(0, 1, 0),
        q = new T.Quaternion(),
        matrix = new T.Matrix4()
    struts.forEach(({a, b, r}, i) => {
        const d = b.clone().sub(a),
            size = v(r, d.length(), r)
        tubes.setMatrixAt(i, matrix.compose(a.clone().lerp(b, 0.5), q.setFromUnitVectors(y, d.normalize()), size))
    })
    frame.add(tubes)
    return frame
}
/**
 * Compiles the materials of a scene without holding up the page (where the browser can: KHR_parallel_shader_compile). All of them, as
 * one light more is another shader for everything, and twice: as the screen shows them, and as they are drawn into a picture, for a
 * reflection or for what is seen through glass.
 */
export async function compileBoth(renderer, scene, camera, target) {
    await renderer.compileAsync(scene, camera)
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    const inPicture = renderer.compileAsync(scene, camera)
    renderer.setRenderTarget(before)
    await inPicture
}
