import {InstancedMesh, Matrix4, SphereGeometry, UnlitMaterial, Vector3} from 'threepipe'

// The way somebody was found by the game's path finding (sim/path.ts), drawn on the ground as dots: to be seen, not used.

const MOST = 240, APART = 0.7
export class Way {
    readonly mesh: InstancedMesh
    constructor() {
        this.mesh = new InstancedMesh(new SphereGeometry(0.1, 10, 8), new UnlitMaterial({color: '#ffd24a'}) as any, MOST)
        this.mesh.name = 'Way'
        this.mesh.count = 0
        this.mesh.frustumCulled = false
        this.mesh.castShadow = false
        Object.assign(this.mesh.userData, {__keepShadowDef: true, userSelectable: false})
    }
    draw(ways: {x: number, z: number}[][], height: (x: number, z: number) => number) {
        const m = new Matrix4(), v = new Vector3()
        let n = 0
        for (const way of ways) for (let k = 1; k < way.length; k++) {
            const a = way[k - 1], b = way[k], long = Math.hypot(b.x - a.x, b.z - a.z)
            // (from its end: the dots lie still while one walks along them)
            for (let d = 0; d < long && n < MOST; d += APART) { const x = b.x + (a.x - b.x) * d / long, z = b.z + (a.z - b.z) * d / long; this.mesh.setMatrixAt(n++, m.setPosition(v.set(x, height(x, z) + 0.12, z))) }
        }
        this.mesh.count = n
        this.mesh.visible = n > 0
        this.mesh.instanceMatrix.needsUpdate = true
    }
}
