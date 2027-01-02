// What the renderers of all walk-in studios (render.js, hall.js) do alike: the shadows of the person's lamps, the dark below the product, and
// what the product sees around it. Units are metres of the room.
import * as T from 'threepipe'

const V = (...p) => new T.Vector3(...p)
/** The uniforms of `lampGLSL` (lamps.js). Before the materials are made: each copies the list */
export function lampUniforms(gl, U, tint = [1, 1, 1]) {
    const tile = gl.capabilities.maxTextureSize < 8192 ? 512 : 1024
    const shadows = new T.WebGLRenderTarget(4 * tile, 2 * tile, {depthTexture: new T.DepthTexture(4 * tile, 2 * tile, T.UnsignedIntType)})
    const under = new T.WebGLRenderTarget(512, 512, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter})
    U('seed', new T.Vector2())
    U('underAt', new T.Vector4())
    U('sunTint', new T.Color(...tint))
    U('plinth', 1)
    U('lamps', 0)
    for (const k of ['lampAt', 'lampTo', 'lampTint']) U(k, Array.from({length: 8}, () => V()))
    U('lampPV', Array.from({length: 8}, () => new T.Matrix4()))
    U('lampSize', Array.from({length: 8}, () => new T.Vector2()))
    U('lampDepth', shadows.depthTexture)
    U('under', under.texture)
    const own = new T.WebGLRenderTarget(1024, 1024, {depthTexture: new T.DepthTexture(1024, 1024, T.UnsignedIntType)})
    U('ownShadow', own.depthTexture)
    U('ownPV', new T.Matrix4())
    return {tile, shadows, under, own}
}
/**
 * `subject`: the group with the meshes of the product, for its shadows. `open`: what light goes through, without a shadow. `reflect`: draws the
 * mirrors of the room for a camera, or for a look all around. `own`: the meshes that the first lamp stands for, and the product does not see as part of the room.
 */
export function shared(gl, scene, u, {tile, shadows, under, own: ownTarget}, {subject, open, reflect, own, far = 120}) {
    const depth = new T.MeshBasicMaterial({side: T.DoubleSide})
    // The product: where it is, and who draws the product itself into a picture of the room (places.js)
    const aim = {center: V(4.5, 0.91, 2.7), half: 0.24, draw: null}
    const upward = new T.OrthographicCamera()
    const height = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {underAt: u.underAt},
        vertexShader:
            'varying float h;uniform vec4 underAt;void main(){vec4 p=modelMatrix*vec4(position,1.);h=max(0.,p.y-underAt.y)/underAt.w*2.8;gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(exp(-h*36.),exp(-h*8.),exp(-h*1.55),1.);}',
    })
    /** The product from below, by its height over the ground: for the contact shadow */
    function groundShadow() {
        const {x, y, z, w} = u.underAt.value,
            before = gl.getClearColor(new T.Color()),
            alpha = gl.getClearAlpha(),
            shown = subject.visible
        Object.assign(upward, {left: -w / 2, right: w / 2, top: w / 2, bottom: -w / 2, near: 0, far: w * 2})
        upward.updateProjectionMatrix()
        upward.position.set(x, y - 0.01 * w, z)
        upward.up.set(0, 0, 1)
        upward.lookAt(x, y + 1, z)
        upward.updateMatrixWorld()
        subject.visible = true
        gl.setClearColor(0, 0)
        subject.traverse(o => {
            if (o.isMesh) o.material = height
        })
        gl.setRenderTarget(under)
        gl.clear()
        gl.render(subject, upward)
        gl.setRenderTarget(null)
        gl.setClearColor(before, alpha)
        subject.visible = shown
    }
    /** Where the product is: its middle, its length, and the height of the ground below it */
    function aimProduct(center, length, ground) {
        if (ground !== undefined) {
            u.underAt.value.set(center.x, ground, center.z, length * 2.8)
            groundShadow()
        }
        aim.center.copy(center)
        aim.half = Math.max(0.03, length * 0.9)
    }
    // The depth of the room and the product as lamp `i` sees them
    const lampEye = new T.PerspectiveCamera(100, 1, 0.01, 16)
    function lampShadows(i, at, to) {
        const flat = Math.abs(to.y) > 0.99
        lampEye.position.copy(at)
        lampEye.up.set(0, flat ? 0 : 1, flat ? 1 : 0)
        lampEye.lookAt(V().copy(at).add(to))
        lampEye.updateMatrixWorld()
        u.lampPV.value[i].multiplyMatrices(lampEye.projectionMatrix, lampEye.matrixWorldInverse)
        const hidden = [],
            before = gl.getRenderTarget(),
            clears = gl.autoClear,
            shown = subject.visible
        scene.traverse(o => {
            if (o.visible && open(o)) hidden.push(o)
        })
        for (const o of hidden) o.visible = false
        subject.visible = true
        scene.overrideMaterial = depth
        u.lampDepth.value = null
        shadows.viewport.set((i % 4) * tile, Math.floor(i / 4) * tile, tile, tile)
        shadows.scissor.copy(shadows.viewport)
        shadows.scissorTest = true
        gl.autoClear = true
        gl.setRenderTarget(shadows)
        gl.render(scene, lampEye)
        u.lampDepth.value = shadows.depthTexture
        gl.autoClear = clears
        gl.setRenderTarget(before)
        scene.overrideMaterial = null
        subject.visible = shown
        for (const o of hidden) o.visible = true
    }
    // The product alone, seen from a sun in this direction (`pastProduct` in lamps.js)
    const sunEye = new T.OrthographicCamera()
    function ownShadow(toSun) {
        const {half} = aim,
            shown = subject.visible,
            before = gl.getRenderTarget()
        Object.assign(sunEye, {left: -half, right: half, top: half, bottom: -half, near: 0, far: half * 8})
        sunEye.updateProjectionMatrix()
        sunEye.position.copy(aim.center).addScaledVector(toSun, half * 4)
        sunEye.lookAt(aim.center)
        sunEye.updateMatrixWorld()
        u.ownPV.value.multiplyMatrices(sunEye.projectionMatrix, sunEye.matrixWorldInverse)
        subject.visible = true
        subject.traverse(o => {
            if (o.isMesh) o.material = depth
        })
        u.ownShadow.value = null
        gl.setRenderTarget(ownTarget)
        gl.clear()
        gl.render(subject, sunEye)
        u.ownShadow.value = ownTarget.depthTexture
        gl.setRenderTarget(before)
        subject.visible = shown
    }
    /** What one sees from a point, all around: 512 × 256 pixels of light, the first row at the bottom */
    function surroundings(at) {
        const cube = new T.WebGLCubeRenderTarget(512, {type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}),
            six = new T.CubeCamera(0.02, far, cube)
        six.coordinateSystem = gl.coordinateSystem
        six.updateCoordinateSystem()
        const out = new T.WebGLRenderTarget(512, 256, {type: T.FloatType, depthBuffer: false}),
            {draw} = aim,
            before = gl.getRenderTarget(),
            clears = gl.autoClear,
            lamp = []
        const unfold = new T.FullScreenQuad(
            new T.ShaderMaterial({
                uniforms: {cube: {value: cube.texture}},
                vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
                fragmentShader:
                    'varying vec2 v;uniform samplerCube cube;void main(){float a=(v.x-.5)*6.28318531,b=(v.y-.5)*3.14159265;gl_FragColor=vec4(textureCube(cube,vec3(-cos(b)*cos(a),sin(b),cos(b)*sin(a))).rgb,1.);}',
            })
        )
        const data = new Float32Array(512 * 256 * 4)
        try {
            aim.draw = null
            gl.autoClear = true
            scene.traverse(o => {
                if (o.visible && own(o)) lamp.push(o)
            })
            for (const o of lamp) o.visible = false
            six.children.forEach((face, i) => {
                face.position.copy(at)
                face.updateMatrixWorld()
                reflect(face, true)
                gl.setRenderTarget(cube, i)
                gl.render(scene, face)
            })
            gl.setRenderTarget(out)
            unfold.render(gl)
            gl.readRenderTargetPixels(out, 0, 0, 512, 256, data)
        } finally {
            for (const o of lamp) o.visible = true
            aim.draw = draw
            gl.autoClear = clears
            gl.setRenderTarget(before)
            for (const it of [cube, out, unfold.material, unfold]) it.dispose()
        }
        return data
    }
    return {aim, aimProduct, lampShadows, surroundings, ownShadow}
}
