import {
    _testFinish,
    _testStart,
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Box3,
    BufferGeometry2,
    Color,
    LoadingScreenPlugin,
    MaterialExtension,
    Points,
    PointsMaterial2,
    Raycaster,
    shaderReplaceString,
    Sphere,
    ThreeViewer,
    Matrix4,
    Plane,
    Vector2,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

const counts = [500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000]

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: false,
        plugins: [LoadingScreenPlugin],
    })
    viewer.scene.setBackgroundColor('#020206')
    const camera = viewer.scene.mainCamera
    camera.position.set(0, 3.4, 5.4)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    const galaxy = createGalaxyExtension()
    const material = new PointsMaterial2({
        sizeMode: 'world', size: 0.01, minPixelSize: 0.5, maxPixelSize: 6,
        transparent: true, depthWrite: false, blending: AdditiveBlending,
    })
    material.registerMaterialExtensions([galaxy.extension])
    const points = viewer.scene.addObject(new Points(new BufferGeometry(), material))
    points.frustumCulled = false // the shader places the points; the geometry only holds their random seeds

    const state = {
        count: window.TESTING ? 0 : 2, // index in counts: two million
        speed: window.TESTING ? 0 : 0.25, // still in the tests, for their screenshots
        bang: window.TESTING ? 1 : 0, // the big bang animation: 0 → 1
    }
    galaxy.uniforms.galaxyExpand.value = state.bang

    // only random seeds, two bytes each: the shader turns them into a galaxy with the uniforms of the extension
    function generate() {
        const count = window.TESTING ? 50_000 : counts[state.count]
        const geometry = new BufferGeometry2()
        const random = seededRandom(7)
        geometry.setAttribute('position', new BufferAttribute(randomUint16(count * 3, random), 3, true))
        geometry.setAttribute('galaxySeed', new BufferAttribute(randomUint16(count * 2, random), 2, true))
        // where the shader puts the points: the camera's near and far planes come from the scene's bounds, and the seeds
        // alone are in a unit cube
        geometry.boundingBox = new Box3(new Vector3(-3.5, -1.2, -3.5), new Vector3(3.5, 1.2, 3.5))
        geometry.boundingSphere = new Sphere(new Vector3(), 3.7)
        points.geometry.dispose()
        points.geometry = geometry
        // additive points get brighter with their density: the same look at any count
        galaxy.uniforms.galaxyDensity.value = 2_000_000 / count
        viewer.setDirty()
    }
    generate()

    // the pointer pulls the stars near the point it's over (on the galaxy's plane) into a swirl; it fades in and out
    const raycaster = new Raycaster()
    const pointer = new Vector2()
    const inverse = new Matrix4()
    const plane = new Plane(new Vector3(0, 1, 0), 0)
    const target = new Vector3()
    let pointerTarget = 0, pointerStrength = 0
    viewer.canvas.addEventListener('pointermove', (e) => {
        const rect = viewer.canvas.getBoundingClientRect()
        pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
        pointerTarget = 1
    })
    viewer.canvas.addEventListener('pointerleave', () => pointerTarget = 0)

    let time = 0
    viewer.addEventListener('preFrame', (ev) => {
        const dt = Math.min(0.05, (ev.deltaTime ?? 16) / 1000)
        const bangActive = state.bang < 1
        const pointerActive = Math.abs(pointerTarget - pointerStrength) > 0.001 || pointerStrength > 0.001
        if (!state.speed && !bangActive && !pointerActive) return
        time += dt * state.speed
        if (bangActive) state.bang = Math.min(1, state.bang + dt / 3)
        galaxy.uniforms.galaxyTime.value = time
        // the radius grows fast, then slows down, as the arms wind up
        galaxy.uniforms.galaxyExpand.value = 1 - Math.pow(1 - state.bang, 3)
        pointerStrength += (pointerTarget - pointerStrength) * Math.min(1, dt * 5)
        // where the pointer's ray meets the galaxy's plane (y = 0 in the points' own space)
        raycaster.setFromCamera(pointer, camera)
        const ray = raycaster.ray.clone().applyMatrix4(inverse.copy(points.matrixWorld).invert())
        const hit = ray.intersectPlane(plane, target)
        if (!hit) pointerTarget = 0
        else galaxy.uniforms.galaxyPointer.value.copy(hit)
        galaxy.uniforms.galaxyPointerStrength.value = pointerStrength
        viewer.setDirty()
    })

    const u = galaxy.uniforms
    const settings = {
        get count() {return state.count},
        set count(v: number) {state.count = v; generate()},
        get branches() {return u.galaxyBranches.value},
        set branches(v: number) {u.galaxyBranches.value = v; viewer.setDirty()},
        get spin() {return u.galaxySpin.value},
        set spin(v: number) {u.galaxySpin.value = v; viewer.setDirty()},
        get randomness() {return u.galaxyRandomness.value},
        set randomness(v: number) {u.galaxyRandomness.value = v; viewer.setDirty()},
        get randomnessPower() {return u.galaxyRandomnessPower.value},
        set randomnessPower(v: number) {u.galaxyRandomnessPower.value = v; viewer.setDirty()},
        get thickness() {return u.galaxyThickness.value},
        set thickness(v: number) {u.galaxyThickness.value = v; viewer.setDirty()},
        get core() {return u.galaxyConcentration.value},
        set core(v: number) {u.galaxyConcentration.value = v; viewer.setDirty()},
        get brightness() {return u.galaxyBrightness.value},
        set brightness(v: number) {u.galaxyBrightness.value = v; viewer.setDirty()},
        get speed() {return state.speed},
        set speed(v: number) {state.speed = v},
        get size() {return material.size * 1000},
        set size(v: number) {material.size = v / 1000; material.setDirty()},
        get gravity() {return u.galaxyPointerGravity.value},
        set gravity(v: number) {u.galaxyPointerGravity.value = v; viewer.setDirty()},
        get inside() {return '#' + u.galaxyInside.value.getHexString()},
        set inside(v: string) {u.galaxyInside.value.set(v); viewer.setDirty()},
        get outside() {return '#' + u.galaxyOutside.value.getHexString()},
        set outside(v: string) {u.galaxyOutside.value.set(v); viewer.setDirty()},
    }
    createExampleCard(viewer, {
        description: [
            'A spiral galaxy of up to ten million points. The geometry only holds random numbers; a material extension on PointsMaterial2 turns them into arms in the vertex shader, so every slider changes all the points at once, with nothing rebuilt.',
            'Move the pointer over it: the stars near it swirl in towards it. The inner arms turn faster than the outer ones; press Big bang to start it again.',
        ],
        actions: [
            {type: 'button', label: 'Big bang', icon: 'sparkles', value: () => {state.bang = 0}},
            {type: 'dropdown', label: 'Points', property: [settings, 'count'], children: counts.map((c, i) => ({label: c.toLocaleString(), value: i}))},
            {type: 'slider', label: 'Arms', property: [settings, 'branches'], bounds: [1, 9], stepSize: 1},
            {type: 'slider', label: 'Spin', property: [settings, 'spin'], bounds: [-6, 6], stepSize: 0.05},
            {type: 'slider', label: 'Randomness', property: [settings, 'randomness'], bounds: [0, 1], stepSize: 0.01},
            {type: 'slider', label: 'Randomness power', property: [settings, 'randomnessPower'], bounds: [1, 8], stepSize: 0.1},
            {type: 'slider', label: 'Thickness', property: [settings, 'thickness'], bounds: [0, 1], stepSize: 0.01},
            {type: 'slider', label: 'Bright core', property: [settings, 'core'], bounds: [0.5, 4], stepSize: 0.05},
            {type: 'slider', label: 'Pointer gravity', property: [settings, 'gravity'], bounds: [0, 1], stepSize: 0.01},
            {type: 'color', label: 'Inside', property: [settings, 'inside']},
            {type: 'color', label: 'Outside', property: [settings, 'outside']},
            {type: 'slider', label: 'Brightness', property: [settings, 'brightness'], bounds: [0.05, 2], stepSize: 0.01},
            {type: 'slider', label: 'Rotation speed', property: [settings, 'speed'], bounds: [0, 2], stepSize: 0.01},
            {type: 'slider', label: 'Point size', property: [settings, 'size'], bounds: [2, 40], stepSize: 0.5},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.appendChild(material.uiConfig)

}

/** Random 16-bit numbers from a seeded generator: the same galaxy on every load */
function randomUint16(length: number, random: () => number) {
    const array = new Uint16Array(length)
    for (let i = 0; i < length; i++) array[i] = random() >>> 16
    return array
}

/** mulberry32, a small fast seeded generator of 32-bit numbers (public domain) */
function seededRandom(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = a
        t = Math.imul(t ^ t >>> 15, t | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return (t ^ t >>> 14) >>> 0
    }
}

/**
 * A material extension for PointsMaterial2 that places the points of a spiral galaxy from random seeds: `position`
 * holds (radius, arm, height) seeds and `galaxySeed` two more, all between 0 and 1. The arms wind with the radius
 * (spin), and turn over time, the inner part faster. The colour goes from inside to outside, with soft round points
 * for the additive blending.
 */
function createGalaxyExtension() {
    const uniforms = {
        galaxyRadius: {value: 2},
        galaxyExpand: {value: 0},
        galaxyBranches: {value: 4},
        galaxySpin: {value: 1.6},
        galaxyRandomness: {value: 0.32},
        galaxyRandomnessPower: {value: 3},
        galaxyThickness: {value: 0.35},
        galaxyConcentration: {value: 1.6},
        galaxyBrightness: {value: 0.3},
        galaxyDensity: {value: 1},
        galaxyTime: {value: 0},
        galaxyPointer: {value: new Vector3()},
        galaxyPointerStrength: {value: 0},
        galaxyPointerGravity: {value: 0.7},
        galaxyInside: {value: new Color('#ff8a3d')},
        galaxyOutside: {value: new Color('#2f5bff')},
    }
    const extension: MaterialExtension = {
        isCompatible: (material) => !!(material as any).isPointsMaterial2,
        extraUniforms: uniforms,
        computeCacheKey: () => 'galaxy',
        parsVertexSnippet: `
            uniform float galaxyRadius;
            uniform float galaxyExpand;
            uniform float galaxyBranches;
            uniform float galaxySpin;
            uniform float galaxyRandomness;
            uniform float galaxyRandomnessPower;
            uniform float galaxyThickness;
            uniform float galaxyConcentration;
            uniform float galaxyTime;
            uniform vec3 galaxyPointer;
            uniform float galaxyPointerStrength;
            uniform float galaxyPointerGravity;
            attribute vec2 galaxySeed;
            varying float vGalaxyRadius;
            varying float vGalaxyPull;
        `,
        parsFragmentSnippet: `
            uniform vec3 galaxyInside;
            uniform vec3 galaxyOutside;
            uniform float galaxyBrightness;
            uniform float galaxyDensity;
            varying float vGalaxyRadius;
            varying float vGalaxyPull;
        `,
        shaderExtender: (shader) => {
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', `
                {
                    // more points near the centre: the radius seed raised to a power
                    float t = pow( position.x, galaxyConcentration );
                    float radius = t * galaxyRadius * galaxyExpand;
                    float arm = floor( position.y * galaxyBranches ) / galaxyBranches * 6.2831853;
                    // winding with the radius, and turning over time: the inner part faster (it has less far to go)
                    float angle = arm + t * galaxySpin * 3.0 + galaxyTime / ( 0.25 + t );
                    // scatter around the arm: mostly close to it, a few far (the power), more away from the centre
                    vec3 r = vec3( galaxySeed.x, position.z, galaxySeed.y ) * 2.0 - 1.0;
                    r = sign( r ) * pow( abs( r ), vec3( galaxyRandomnessPower ) ) * galaxyRandomness * ( radius + 0.05 );
                    r.y *= galaxyThickness;
                    transformed = vec3( cos( angle ) * radius, 0.0, sin( angle ) * radius ) + r;
                    vGalaxyRadius = t;
                    // the pointer: stars near the point it's over are pulled in towards it, and swirl around it
                    vec3 toCenter = galaxyPointer - transformed;
                    float d = length( toCenter.xz );
                    float reach = 1.1;
                    float pull = galaxyPointerStrength * galaxyPointerGravity * ( 1.0 - smoothstep( 0.0, reach, d ) );
                    float swirl = pull * 3.0 * ( 1.0 - d / reach );
                    vec2 offset = - toCenter.xz * ( 1.0 - pull * 0.7 );
                    offset = mat2( cos( swirl ), sin( swirl ), - sin( swirl ), cos( swirl ) ) * offset;
                    transformed.xz = galaxyPointer.xz + offset;
                    transformed.y *= 1.0 - pull * 0.8;
                    vGalaxyPull = pull;
                }
            `, {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'outgoingLight = diffuseColor.rgb;', `
                {
                    float d = length( gl_PointCoord * 2.0 - 1.0 ); // soft round points
                    float falloff = pow( max( 1.0 - d, 0.0 ), 1.5 );
                    vec3 color = mix( galaxyInside, galaxyOutside, smoothstep( 0.0, 0.8, vGalaxyRadius ) );
                    color = mix( color, vec3( 1.0, 0.95, 0.85 ), vGalaxyPull * 0.6 ); // pulled stars glow white
                    diffuseColor.rgb = color * galaxyBrightness * galaxyDensity * falloff;
                }
            `, {prepend: true})
        },
    }
    return {extension, uniforms}
}

_testStart()
init().finally(_testFinish)
