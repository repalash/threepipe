// What several rooms of hall.js have: the dark below the furniture, and a level mirror
import * as T from 'threepipe'

const mipmapped = {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}
/** The room from below, by the height over the ground: 2 · `x` by 2 · `z` metres around `at`, up to `tall`. Draws it, and answers with its texture */
export function contactBelow(scene, {at = [0, 0], x, z, y, tall, above, fade, size = [1024, 1024], leave = []}) {
    const under = new T.OrthographicCamera(-x, x, z, -z, 0.0001, tall),
        target = new T.WebGLRenderTarget(...size, mipmapped)
    under.position.set(at[0], y, at[1])
    under.up.set(0, 0, 1)
    under.lookAt(at[0], 3, at[1])
    const ink = new T.ShaderMaterial({
        side: T.DoubleSide,
        vertexShader: `varying float h;void main(){vec4 p=modelMatrix*vec4(position,1.);h=max(0.,p.y-${above});gl_Position=projectionMatrix*viewMatrix*p;}`,
        fragmentShader: `varying float h;void main(){gl_FragColor=vec4(exp(-h*vec3(${fade.map(f => f.toFixed(2)).join()})),1.);}`,
    })
    return gl => {
        const before = gl.getRenderTarget(),
            shown = leave.filter(o => o.visible)
        for (const o of shown) o.visible = false
        scene.overrideMaterial = ink
        scene.background = new T.Color(0)
        gl.setRenderTarget(target)
        gl.clear()
        gl.render(scene, under)
        scene.overrideMaterial = null
        scene.background = null
        gl.setRenderTarget(before)
        for (const o of shown) o.visible = true
        return target.texture
    }
}
/** A mirror that lies at this height. Draws what it shows to a camera into a picture `width` wide at most, and writes its projection to `into` */
export function mirrorAt(height, width) {
    const eye = new T.PerspectiveCamera(),
        target = new T.WebGLRenderTarget(width, Math.round((width * 9) / 16), mipmapped)
    return (camera, shoot, into, layer = 0) => {
        eye.copy(camera, false)
        eye.layers.set(layer)
        eye.projectionMatrix.elements[9] *= -1 // the shift of the lens
        eye.position.y = 2 * height - camera.position.y
        const ahead = camera.getWorldDirection(new T.Vector3())
        ahead.y *= -1
        eye.lookAt(ahead.add(eye.position))
        eye.updateMatrixWorld()
        into.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
        shoot(eye, target)
        return target.texture
    }
}
/** The shadows a sun throws in the room: an orthographic camera `away` metres from the middle, of `x` by `y`. Draws them with what is not `open` */
export function sunShadows(scene, u, {x, y, away, far, open, size = [2048, 1536]}) {
    const eye = new T.OrthographicCamera(-x, x, y, -y, 0.1, far),
        map = new T.WebGLRenderTarget(...size),
        depth = new T.MeshBasicMaterial({side: T.DoubleSide, colorWrite: false})
    map.depthTexture = new T.DepthTexture(...size, T.UnsignedIntType)
    return gl => {
        eye.position.copy(u.L.value).multiplyScalar(away)
        eye.lookAt(0, 0, 0)
        eye.updateMatrixWorld()
        u.sunPV.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
        const hidden = [],
            before = gl.getRenderTarget()
        scene.traverse(o => {
            if (o.visible && o.isMesh && open(o)) hidden.push(o)
        })
        for (const o of hidden) o.visible = false
        scene.overrideMaterial = depth
        u.shadow.value = null
        gl.setRenderTarget(map)
        gl.clear()
        gl.render(scene, eye)
        scene.overrideMaterial = null
        for (const o of hidden) o.visible = true
        gl.setRenderTarget(before)
        u.shadow.value = map.depthTexture
    }
}
/** How much of that sun reaches a cube of this size around the product, 0 to 1 */
export function sunMeter(u) {
    const meter = new T.WebGLRenderTarget(1, 1, {type: T.FloatType, depthBuffer: false}),
        at = {value: new T.Vector3()},
        span = {value: 0}
    const quad = new T.FullScreenQuad(
        new T.ShaderMaterial({
            uniforms: {shadow: u.shadow, sunPV: u.sunPV, at, span},
            vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
            fragmentShader: `uniform sampler2D shadow;uniform mat4 sunPV;uniform vec3 at;uniform float span;
                void main(){
                    float sum=0.;
                    for(int i=0;i<216;i++){
                        vec3 p=at+span*((vec3(float(i%6),float((i/6)%6),float(i/36))+.5)/6.-.5),q=(sunPV*vec4(p,1.)).xyz*.5+.5;
                        sum+=step(q.z,texture(shadow,q.xy).r+.0003);
                    }
                    gl_FragColor=vec4(sum/216.);
                }`,
        })
    )
    return (gl, center, length) => {
        const before = gl.getRenderTarget(),
            pixel = new Float32Array(4)
        at.value.copy(center)
        span.value = length
        gl.setRenderTarget(meter)
        quad.render(gl)
        gl.readRenderTargetPixels(meter, 0, 0, 1, 1, pixel)
        gl.setRenderTarget(before)
        return pixel[0]
    }
}
/**
 * One mesh for all that has the same material in a group of the scene: a room has up to 4000 pieces, and each would be drawn on its own. They keep
 * their place in the group, and the position each vertex had in its own piece (`own`, for the materials that draw by it).
 */
export function mergePieces(scene) {
    for (const group of scene.children.filter(o => o.isGroup)) {
        group.updateMatrixWorld(true)
        const into = new T.Matrix4().copy(group.matrixWorld).invert(),
            kinds = new Map()
        group.traverse(o => {
            if (o.isMesh) kinds.set(o.material, [...(kinds.get(o.material) || []), o])
        })
        for (const [material, pieces] of kinds) {
            const count = pieces.reduce((n, o) => n + o.geometry.attributes.position.count, 0),
                corners = pieces.reduce((n, o) => n + (o.geometry.index ?? o.geometry.attributes.position).count, 0),
                [position, normal, own] = [0, 1, 2].map(() => new Float32Array(count * 3)),
                uv = new Float32Array(count * 2),
                index = new Uint32Array(corners),
                p = new T.Vector3()
            let base = 0,
                corner = 0
            for (const o of pieces) {
                const matrix = new T.Matrix4().multiplyMatrices(into, o.matrixWorld),
                    turn = new T.Matrix3().getNormalMatrix(matrix),
                    {attributes: a, index: i} = o.geometry
                for (let j = 0; j < a.position.count; j++) {
                    p.fromBufferAttribute(a.position, j).toArray(own, (base + j) * 3)
                    p.applyMatrix4(matrix).toArray(position, (base + j) * 3)
                    p.fromBufferAttribute(a.normal, j).applyMatrix3(turn).toArray(normal, (base + j) * 3)
                    if (a.uv) uv.set([a.uv.getX(j), a.uv.getY(j)], (base + j) * 2)
                }
                const n = (i ?? a.position).count
                for (let j = 0; j < n; j++) index[corner++] = base + (i ? i.getX(j) : j)
                base += a.position.count
            }
            const geometry = new T.BufferGeometry()
            for (const [name, array, size] of [['position', position, 3], ['normal', normal, 3], ['own', own, 3], ['uv', uv, 2]])
                geometry.setAttribute(name, new T.BufferAttribute(array, size))
            geometry.setIndex(new T.BufferAttribute(index, 1))
            const one = new T.Mesh(geometry, material)
            one.name = pieces[0].name
            for (const o of pieces) {
                o.removeFromParent()
                o.geometry.dispose()
            }
            group.add(one)
        }
    }
}
