import {
    _testFinish,
    _testStart,
    Box3,
    CanvasTexture,
    CylinderGeometry,
    DirectionalLight2,
    GBufferPlugin,
    glsl,
    Group,
    IMaterial,
    IObject3D,
    LoadingScreenPlugin,
    MaterialExtension,
    MathUtils,
    Mesh,
    Object3D,
    PhysicalMaterial,
    PickingPlugin,
    PlaneGeometry,
    ProgressivePlugin,
    RepeatWrapping,
    shaderReplaceString,
    SphereGeometry,
    SRGBColorSpace,
    ThreeViewer,
    TonemapPlugin,
    TorusGeometry,
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionPlugin,
    UnlitMaterial,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// TransmissionPlugin: rough and thick glass. Pick a scene, switch the blur mode and the refraction model, and look at
// what the shader does with the debug views. Click a glass object to edit its material (and its own refraction model).
// Query params: scene=<id>, view=<id>, mode=<blur mode>, model=<refraction model>.

// region Scenes

interface SceneEntry {
    id: string
    label: string
    url?: string // a GLB; without it the scene is made by `create`
    create?: () => Object3D
    credit: string
    backdrop: boolean // a striped backdrop behind by default (the Backdrop toggle), to see the refraction
    view: [number, number, number] // direction of the camera from the centre of the model
    fit?: number // camera distance multiplier, default 1
}

const khronos = (name: string) => `https://samples.threepipe.org/khronos/${name}.glb`

// Glass test scenes, made with three.js (closed lathe glassware with real wall and bottom thickness, liquids, Cornell
// boxes), CC0
function glassScene(id: string, label: string, backdrop: boolean, view: [number, number, number], fit?: number): SceneEntry {
    return {id, label, url: `https://files.threepipe.org/p/glass-scenes/${id}.glb`, backdrop, view, fit, credit: label + ': glass test scene, CC0.'}
}

const SCENES: SceneEntry[] = [
    {
        id: 'spheres', label: 'Spheres over checker', create: createSpheresScene, backdrop: false, view: [0, 0, 1], fit: 0.5,
        credit: 'Made in this example. Roughness 0.1, 0.3, 0.6, 1 from the left, over stripes, a checker and a red bar.',
    },
    {
        id: 'balls', label: 'Glass balls, ring and pillars', create: createBallsScene, backdrop: true, view: [0, 0.25, 1],
        credit: 'Made in this example. Roughness 0, 0.15, 0.35, 0.6 from the left, a gold ring inside the clear ball; the pillars are close behind the second and the fourth ball, far behind the others.',
    },
    {
        id: 'GlassVaseFlowers', label: 'Glass vase with flowers', url: khronos('GlassVaseFlowers'), backdrop: false, view: [0, 0.15, 1],
        credit: 'Glass Vase Flowers, Khronos glTF sample assets, CC0 (2023, public domain).',
    },
    {
        id: 'MosquitoInAmber', label: 'Mosquito in amber', url: khronos('MosquitoInAmber'), backdrop: false, view: [0.3, 0.2, 1],
        credit: 'Mosquito in Amber, Khronos glTF sample assets, CC-BY 4.0, © 2018, 2019 Sketchfab.',
    },
    {
        id: 'GlassHurricaneCandleHolder', label: 'Hurricane candle holder', url: khronos('GlassHurricaneCandleHolder'), backdrop: false, view: [0, 0.2, 1],
        credit: 'Glass Hurricane Candle Holder, Khronos glTF sample assets, CC-BY 4.0, © 2021 Wayfair, LLC.',
    },
    {
        id: 'CompareVolume', label: 'Compare volume', url: khronos('CompareVolume'), backdrop: true, view: [0, 0.15, 1],
        credit: 'Compare Volume, Khronos glTF sample assets, CC0 (2024, public domain).',
    },
    {
        id: 'TransmissionRoughnessTest', label: 'Transmission roughness test', url: khronos('TransmissionRoughnessTest'), backdrop: false, view: [0, 0.1, 1],
        credit: 'Transmission Roughness Test, Khronos glTF sample assets, CC-BY 4.0, © 2021 Analytical Graphics, Inc.',
    },
    glassScene('cornell-solids', 'Cornell box: glass sphere, cube, flint prism', false, [0, 0.05, 1], 0.9),
    glassScene('cornell-glassware', 'Cornell box: water glass with ice, red wine, soda bottle', false, [0, 0.05, 1], 0.9),
    glassScene('table-glassware', 'Glassware on a table (real size)', false, [0, 0.15, 1], 0.55),
    glassScene('glass-behind-glass', 'Glass behind glass: tumblers in a row, two panes, a sphere', false, [0, 0.18, 1], 0.6),
    glassScene('tumbler', 'Tumbler with a thick bottom', true, [0, 0.15, 1]),
    glassScene('rough-block', 'Rough glass block, spheres inside near the front and the back', true, [0, 0.1, 1]),
    glassScene('glass-of-water', 'Glass of water with ice', true, [0, 0.15, 1]),
    glassScene('wine-glass', 'Wine glass with red wine', true, [0, 0.1, 1]),
    glassScene('soda-bottle', 'Soda bottle with cola (green glass)', true, [0, 0.1, 1]),
]

function glass(roughness: number) {
    return new PhysicalMaterial({
        color: 0xffffff,
        roughness,
        metalness: 0,
        ior: 1.5,
        transmission: 1,
        thickness: 0.84, // the diameter: thick glass for the refraction models (0 would be thin-walled)
    })
}

function createBallsScene(): Object3D {
    const group = new Group()
    const ball = new SphereGeometry(0.42, 128, 96)
    const pillar = new CylinderGeometry(0.08, 0.08, 1.6, 48)
    const colors = [0xe4572e, 0xf3a712, 0x29a36a, 0x3d6fd1]
    ;[0, 0.15, 0.35, 0.6].forEach((roughness, i) => {
        const sphere = new Mesh(ball, glass(roughness))
        sphere.name = 'glass ball, roughness ' + roughness
        sphere.position.set((i - 1.5) * 1, 0, 0)
        group.add(sphere)
        // close behind every other ball: the depth-aware mode keeps it sharper than the far ones
        const p = new Mesh(pillar, new PhysicalMaterial({color: colors[i], roughness: 0.4}))
        p.name = 'pillar ' + i
        p.position.set((i - 1.5) * 1 + 0.12, 0, i % 2 ? -0.55 : -1.4)
        group.add(p)
    })
    // an opaque object inside the clear ball: the trace meets it on the way out (yellow in the 'Trace and back face' view)
    const ring = new Mesh(new TorusGeometry(0.22, 0.04, 32, 96), new PhysicalMaterial({color: 0xd4af37, metalness: 1, roughness: 0.25}))
    ring.name = 'ring inside the clear ball'
    ring.position.set(-1.5, 0, 0)
    ring.rotation.set(0.5, 0.4, 0)
    group.add(ring)
    return group
}

function createSpheresScene(): Object3D {
    const group = new Group()
    const background = new Mesh(new PlaneGeometry(8, 4), new UnlitMaterial({map: makeBackdropTexture(1)}))
    background.position.set(0, 0, -1.5)
    group.add(background)
    const roughness = [0.1, 0.3, 0.6, 1]
    roughness.forEach((r, i) => {
        const sphere = new Mesh(new SphereGeometry(0.42, 64, 32), new PhysicalMaterial({
            color: 0xffffff,
            metalness: 0,
            roughness: r,
            transmission: 1,
            ior: 1.5,
            thickness: 0.84, // the diameter: thick glass for the refraction models (0 would be thin-walled)
        }))
        sphere.name = 'glass-roughness-' + r
        sphere.position.set((i - 1.5) * 0.95, 0, 0)
        group.add(sphere)
    })
    const light = new DirectionalLight2(0xffffff, 1)
    light.position.set(2, 3, 4)
    group.add(light)
    return group
}

/**
 * Stripes of 16 px on the left, a checker of 32 px on the right and a red bar across: fine detail to see the blur.
 */
function makeBackdropTexture(repeat: number) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 512
    const ctx = canvas.getContext('2d')!
    for (let x = 0; x < 512; x += 16) {
        ctx.fillStyle = x / 16 % 2 ? '#111111' : '#f0f0f0'
        ctx.fillRect(x, 0, 16, 512)
    }
    for (let y = 0; y < 512; y += 32) for (let x = 512; x < 1024; x += 32) {
        ctx.fillStyle = (x + y) / 32 % 2 ? '#111111' : '#f0f0f0'
        ctx.fillRect(x, y, 32, 32)
    }
    ctx.fillStyle = '#ff2020'
    ctx.fillRect(0, 240, 1024, 32)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(repeat, repeat)
    return texture
}

// endregion

// region Debug views

/**
 * A debug view replaces the colour of the transmissive pixels (PhysicalMaterial with transmission > 0), or of the
 * full-screen probe, with a GLSL snippet after `#include <opaque_fragment>`, in the scope of three's transmission shader.
 * The plugin's shaders leave what they chose in globals: transmissionDebugLod, transmissionDebugGap and
 * transmissionDebugRejected in 'depth-aware' (TRANSMISSION_DEPTH_AWARE == 1), and transmissionDebugExit,
 * transmissionDebugInside, transmissionDebugTir, transmissionDebugBackface and transmissionDebugHit with a refraction
 * model other than 'fixed' (TRANSMISSION_MODEL > 0).
 */
interface DebugView {
    id: string
    label: string
    help: string
    fragment?: string // for the transmissive materials
    probe?: string // for the full-screen probe, a transmissive quad drawn over everything
    tonemap?: boolean // false: tone mapping off, so the colours are the ones of the legend
    legend?: () => {gradient: [string, string]} | {swatches: [string, string][]}
}

const heatmapGlsl = glsl`
    vec3 tbHeatmap(float t) {
        t = clamp(t, 0., 1.);
        vec3 c = mix(vec3(0.1, 0.2, 1.), vec3(0., 0.9, 0.9), smoothstep(0., 0.25, t));
        c = mix(c, vec3(0.1, 0.9, 0.1), smoothstep(0.25, 0.5, t));
        c = mix(c, vec3(1., 0.9, 0.), smoothstep(0.5, 0.75, t));
        return mix(c, vec3(1., 0.1, 0.05), smoothstep(0.75, 1., t));
    }
`
const heatmapCss = 'linear-gradient(90deg, rgb(26,51,255), rgb(0,230,230) 25%, rgb(26,230,26) 50%, rgb(255,230,0) 75%, rgb(255,26,13))'

const depthAwareIf = '#if defined(TRANSMISSION_DEPTH_AWARE) && TRANSMISSION_DEPTH_AWARE == 1'
// the defines are set (0 or 1) on every transmissive physical material once the plugin has seen it render
const refractionIf = '#if defined(TRANSMISSION_MODEL) && TRANSMISSION_MODEL > 0'
const distanceIf = '#if defined(TRANSMISSION_MODEL) && (TRANSMISSION_DEPTH_AWARE == 1 || TRANSMISSION_MODEL > 0 && TRANSMISSION_HAS_DEPTH == 1)'

const state = {
    scene: 'spheres',
    view: 'final',
    sourceLod: 3,
    gapRange: 2,
    exitRange: 200,
    backdrop: true, // the default of the scene, see SceneEntry.backdrop
}

const DEBUG_VIEWS: DebugView[] = [
    {
        id: 'final', label: 'Final',
        help: 'The final render.',
    },
    {
        id: 'lod', label: 'Blur level', tonemap: false,
        help: 'The mip level each glass pixel samples, from blue (level 0, sharp) to red (the 1×1 average); dark lines at whole levels. mipmap and gaussian: from the roughness only. depth-aware: the level whose blur matches the cone of the rough surface over the distance behind the glass, a different level per pixel.',
        fragment: glsl`
            float tbMaxLod = log2(transmissionSamplerSize.x);
            ${depthAwareIf}
            float tbLod = transmissionDebugLod;
            #else
            float tbLod = roughnessFactor == 0. ? 0. : tbMaxLod * applyIorToRoughness(roughnessFactor, material.ior);
            #endif
            float tbLine = 1. - smoothstep(0., 1.5 * fwidth(tbLod) + 1e-4, abs(fract(tbLod + 0.5) - 0.5));
            vec3 tbColor = tbHeatmap(tbLod / max(tbMaxLod, 1.)) * (1. - 0.6 * tbLine);
            gl_FragColor = vec4(pow(tbColor, vec3(2.2)), 1.);
        `,
        legend: () => ({gradient: ['level 0', 'last level']}),
    },
    {
        id: 'gap', label: 'Gap behind glass', tonemap: false,
        help: 'The distance from the glass to the opaque surface behind it: fixed (depth-aware only): along the view ray at the refracted position; the other models: along the exit ray, to the hit of the trace. Scene units, from blue (0) to red (Distance range); lines every tenth; magenta: only the background behind; grey: no distance (fixed without depth-aware, or no G-buffer).',
        fragment: glsl`
            ${distanceIf}
            vec3 tbColor;
            if (transmissionDebugGap < 0.) tbColor = vec3(0.8, 0.1, 0.8);
            else {
                float tbT = transmissionDebugGap / max(tbGapRange, 1e-4);
                float tbLine = 1. - smoothstep(0., 1.5 * fwidth(tbT * 10.) + 1e-4, abs(fract(tbT * 10. + 0.5) - 0.5));
                tbColor = tbHeatmap(tbT) * (1. - 0.4 * tbLine);
            }
            gl_FragColor = vec4(pow(tbColor, vec3(2.2)), 1.);
            #else
            gl_FragColor = vec4(vec3(0.2), 1.);
            #endif
        `,
        legend: () => ({gradient: ['0', String(state.gapRange)]}),
    },
    {
        id: 'rejected', label: 'Same-side rejected',
        help: 'Red where the opaque surface found behind the glass is in front of it instead (same-side check), so the glass samples the unrefracted position there; the rest is the final render.',
        fragment: glsl`
            ${distanceIf}
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(4., 0., 0.), 0.7 * transmissionDebugRejected);
            #endif
        `,
    },
    {
        id: 'exit', label: 'Exit point', tonemap: false,
        help: 'Refraction models other than fixed: how far the exit point of the ray is from the entry point on the screen, in pixels, from blue (0) to red (Exit range); lines every tenth. For a ball the offset grows towards the rim. Grey: fixed.',
        fragment: glsl`
            ${refractionIf}
            float tbT = transmissionDebugExit / max(tbExitRange, 1.);
            float tbLine = 1. - smoothstep(0., 1.5 * fwidth(tbT * 10.) + 1e-4, abs(fract(tbT * 10. + 0.5) - 0.5));
            gl_FragColor = vec4(pow(tbHeatmap(tbT) * (1. - 0.4 * tbLine), vec3(2.2)), 1.);
            #else
            gl_FragColor = vec4(vec3(0.2), 1.);
            #endif
        `,
        legend: () => ({gradient: ['0 px', state.exitRange + ' px']}),
    },
    {
        id: 'inside', label: 'Path inside', tonemap: false,
        help: 'Refraction models other than fixed: the length of the path inside the glass (sphere: the chord of the tangent sphere; slab: thickness / cos; backface: a blend of the distance to the back face and the thickness), the length the attenuation colour absorbs over. Scene units from blue (0) to red (Distance range). Grey: fixed.',
        fragment: glsl`
            ${refractionIf}
            float tbT = transmissionDebugInside / max(tbGapRange, 1e-4);
            float tbLine = 1. - smoothstep(0., 1.5 * fwidth(tbT * 10.) + 1e-4, abs(fract(tbT * 10. + 0.5) - 0.5));
            gl_FragColor = vec4(pow(tbHeatmap(tbT) * (1. - 0.4 * tbLine), vec3(2.2)), 1.);
            #else
            gl_FragColor = vec4(vec3(0.2), 1.);
            #endif
        `,
        legend: () => ({gradient: ['0', String(state.gapRange)]}),
    },
    {
        id: 'tir', label: 'Total internal reflection',
        help: 'Refraction models other than fixed: red where the ray meets the exit surface beyond the critical angle; it leaves tangent to the surface there. The rest is the final render.',
        fragment: glsl`
            ${refractionIf}
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(4., 0., 0.), 0.7 * transmissionDebugTir);
            #endif
        `,
    },
    {
        id: 'trace', label: 'Trace and back face', tonemap: false,
        help: 'Refraction models other than fixed: where the ray ends. backface: darker where the exit normal comes from the silhouette (no back face at the exit point), striped where the pixel has no back face of its own object (sphere instead). Black: fixed.',
        fragment: glsl`
            ${refractionIf}
            vec3 tbColor = transmissionDebugHit > 1.5 ? vec3(1., 0.85, 0.1) : transmissionDebugHit > 0.5 ? vec3(0.1, 0.8, 0.2) : transmissionDebugHit > -0.5 ? vec3(0.15, 0.35, 1.) :
                transmissionDebugHit > -1.5 ? vec3(0.8, 0.1, 0.8) : vec3(0.5);
            if (transmissionDebugBackface > 1.5 && transmissionDebugBackface < 2.5) tbColor *= 0.45;
            if (transmissionDebugBackface > 2.5 && mod(gl_FragCoord.x + gl_FragCoord.y, 8.) < 4.) tbColor *= 0.25;
            gl_FragColor = vec4(pow(tbColor, vec3(2.2)), 1.);
            #else
            gl_FragColor = vec4(0., 0., 0., 1.);
            #endif
        `,
        legend: () => ({swatches: [
            ['rgb(255,217,26)', 'an opaque object inside the glass'],
            ['rgb(26,204,51)', 'the opaque scene behind (G-buffer)'],
            ['rgb(38,89,255)', 'the background'],
            ['rgb(204,26,204)', 'off the screen: the screen edge or the environment map'],
            ['rgb(128,128,128)', 'no G-buffer: the exit point projected'],
        ]}),
    },
    {
        id: 'source', label: 'Transmission source',
        help: 'The texture the glass samples, full screen, at the level of Source level: the mipmaps three.js makes in mipmap, the Gaussian chain of the plugin in gaussian and depth-aware.',
        probe: glsl`
            vec2 tbUv = gl_FragCoord.xy / transmissionSamplerSize;
            gl_FragColor = vec4(transmissionSamplerMapTexelToLinear(textureBicubic(transmissionSamplerMap, tbUv, tbSourceLod)).rgb, 1.);
        `,
    },
]

function currentView() {
    return DEBUG_VIEWS.find(v => v.id === state.view) ?? DEBUG_VIEWS[0]
}

/**
 * The material extension of the debug views. The view is compiled in (part of the cache key); the ranges and the source
 * level are uniforms.
 */
function makeDebugViewExtension(): MaterialExtension {
    const isProbe = (material: IMaterial) => material.userData.transmissionProbe === true
    const snippet = (material: IMaterial) => {
        const view = currentView()
        return (isProbe(material) ? view.probe : view.fragment) ?? ''
    }
    const sourceLod = {value: state.sourceLod}
    const gapRange = {value: state.gapRange}
    const exitRange = {value: state.exitRange}
    return {
        isCompatible: (material) => (material as any).isMeshPhysicalMaterial === true,
        extraUniforms: {
            tbSourceLod: sourceLod,
            tbGapRange: gapRange,
            tbExitRange: exitRange,
        },
        parsFragmentSnippet: (_renderer, material) => material && snippet(material) ? heatmapGlsl + 'uniform float tbSourceLod;\nuniform float tbGapRange;\nuniform float tbExitRange;\n' : '',
        shaderExtender: (shader, material) => {
            if (isProbe(material)) {
                // a full-screen quad in clip space, whatever the camera
                shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>',
                    '\ngl_Position = vec4(position.xy, 0., 1.);\n', {append: true})
            }
            const s = snippet(material)
            if (!s) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <opaque_fragment>',
                '\n#ifdef USE_TRANSMISSION\n' + s + '\n#endif\n', {append: true})
        },
        onObjectRender: () => {
            sourceLod.value = state.sourceLod
            gapRange.value = state.gapRange
            exitRange.value = state.exitRange
        },
        computeCacheKey: (material) => (isProbe(material) ? 'probe' : '') + (snippet(material) ? currentView().id : ''),
    }
}

// endregion

async function init() {

    const params = new URLSearchParams(location.search)
    state.scene = SCENES.find(s => s.id === params.get('scene'))?.id ?? state.scene
    state.view = DEBUG_VIEWS.find(v => v.id === params.get('view'))?.id ?? state.view
    state.backdrop = (SCENES.find(s => s.id === state.scene) ?? SCENES[0]).backdrop

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        // GBufferPlugin: the depth of the opaque scene, for depth-aware and the trace of the refraction models;
        // ProgressivePlugin: frames keep coming while the camera is still, so the denoised rough glass converges
        plugins: [new LoadingScreenPlugin({preset: 'Black glass'}), GBufferPlugin, PickingPlugin, ProgressivePlugin],
    })

    // added to the materials when they are made, so before any model is loaded
    const debugExtension = makeDebugViewExtension()
    viewer.materialManager.registerMaterialExtension(debugExtension)

    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))
    const mode = params.get('mode')
    if (mode === 'mipmap' || mode === 'gaussian' || mode === 'depth-aware') transmission.mode = mode
    const model = TRANSMISSION_REFRACTION_MODELS.find(m => m === params.get('model'))
    if (model) transmission.refractionModel = model

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: true})
    viewer.scene.backgroundIntensity = 0.6

    // The probe of the 'source' view: a transmissive quad, so three binds the transmission target to it like to the
    // glass, drawn last and over everything. Not in the model root, so it is not in the bounds or cleared with the scene.
    const probeMaterial = new PhysicalMaterial({transmission: 1, roughness: 0, depthTest: false, depthWrite: false})
    probeMaterial.userData.transmissionProbe = true
    const probe = new Mesh(new PlaneGeometry(2, 2), probeMaterial)
    probe.name = 'transmission source probe'
    probe.frustumCulled = false
    probe.renderOrder = 1e9
    probe.visible = false
    viewer.scene.add(probe)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})
    ui.setupPluginUi(PickingPlugin)

    const controls = viewer.scene.mainCamera.controls as any

    // region Scene loading

    let loadToken = 0
    async function loadScene() {
        const token = ++loadToken
        const entry = SCENES.find(s => s.id === state.scene) ?? SCENES[0]
        viewer.scene.clearSceneModels(true)
        const options = {autoScale: true, autoScaleRadius: 2, autoCenter: true}
        const root = entry.create ? viewer.scene.addObject(entry.create(), options) : await viewer.load<IObject3D>(entry.url!, options)
        // another scene was picked while this one loaded
        if (token !== loadToken) {
            root?.dispose?.(true)
            return
        }
        const box = new Box3().setFromObject(viewer.scene.modelRoot)
        const center = box.getCenter(new Vector3())
        const radius = Math.max(box.getSize(new Vector3()).length() / 2, 1e-3)
        // from the direction of the scene's view, at the distance that fits the bounding sphere in the narrower field
        // of view (the vertical one, or the horizontal one in a portrait canvas)
        const camera = viewer.scene.mainCamera
        const vFov = MathUtils.degToRad(camera.fov ?? 45)
        const fov = Math.min(vFov, 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect))
        const distance = radius / Math.sin(fov / 2) * (entry.fit ?? 1)
        camera.position.copy(new Vector3(...entry.view).normalize().multiplyScalar(distance).add(center))
        camera.target.copy(center)
        camera.setDirty()
        bounds = {box, center, radius}
        backdrop = undefined // cleared with the scene
        updateBackdrop()
        info.update()
    }

    // a striped plane behind the model, at 0.6 of its radius
    let bounds: {box: Box3, center: Vector3, radius: number} | undefined
    let backdrop: IObject3D | undefined
    function updateBackdrop() {
        backdrop?.dispose?.(true)
        backdrop = undefined
        if (!state.backdrop || !bounds) return
        const {box, center, radius} = bounds
        const plane = new Mesh(new PlaneGeometry(radius * 6, radius * 3), new UnlitMaterial({map: makeBackdropTexture(2)}))
        plane.name = 'backdrop'
        plane.position.set(center.x, center.y, box.min.z - radius * 0.6)
        backdrop = viewer.scene.addObject(plane, {autoScale: false, autoCenter: false})
    }

    // endregion

    // region View

    function applyView() {
        const view = currentView()
        debugExtension.setDirty?.() // recompiles the materials that have it
        probe.visible = !!view.probe
        const tonemap = viewer.getPlugin(TonemapPlugin)
        if (tonemap) tonemap.enabled = view.tonemap ?? true
        viewer.setDirty()
        info.update()
    }

    // the help of the view, its legend and the credit of the scene, under the controls of the card
    const info = (() => {
        const element = document.createElement('div')
        element.style.cssText = 'display: flex; flex-direction: column; gap: 6px; font-size: 11px; line-height: 1.45;'
        const help = document.createElement('div')
        const legend = document.createElement('div')
        const credit = document.createElement('div')
        credit.style.opacity = '0.7'
        element.append(help, legend, credit)
        return {
            element,
            update() {
                const view = currentView()
                help.textContent = view.help
                legend.innerHTML = ''
                const l = view.legend?.()
                if (l && 'gradient' in l) {
                    const bar = document.createElement('div')
                    bar.style.cssText = `height: 8px; border-radius: 4px; background: ${heatmapCss};`
                    const labels = document.createElement('div')
                    labels.style.cssText = 'display: flex; justify-content: space-between;'
                    labels.innerHTML = `<span>${l.gradient[0]}</span><span>${l.gradient[1]}</span>`
                    legend.append(bar, labels)
                } else if (l) {
                    for (const [color, label] of l.swatches) {
                        const row = document.createElement('div')
                        row.style.cssText = 'display: flex; align-items: center; gap: 6px;'
                        row.innerHTML = `<span style="flex: none; width: 10px; height: 10px; border-radius: 2px; background: ${color}"></span><span>${label}</span>`
                        legend.append(row)
                    }
                }
                credit.textContent = (SCENES.find(s => s.id === state.scene) ?? SCENES[0]).credit
            },
        }
    })()

    // endregion

    createExampleCard(viewer, {
        description: [
            'Rough and thick glass with TransmissionPlugin. The blur mode sets how rough glass blurs what is behind it, the refraction model where thick glass looks. Turn the plugin off to compare with three.js.',
            'Click a glass object to edit its material in the panel, its refraction model too.',
        ],
        actions: [
            {type: 'dropdown', label: 'Scene', property: [state, 'scene'], children: SCENES.map(s => ({label: s.label, value: s.id})), onChange: async() => {
                state.backdrop = (SCENES.find(s => s.id === state.scene) ?? SCENES[0]).backdrop
                return loadScene()
            }},
            {type: 'checkbox', label: 'Plugin enabled', property: [transmission, 'enabled']},
            {type: 'dropdown', label: 'Blur mode', property: [transmission, 'mode'], children: ['mipmap', 'gaussian', 'depth-aware'].map(label => ({label}))},
            {type: 'dropdown', label: 'Refraction', property: [transmission, 'refractionModel'], children: TRANSMISSION_REFRACTION_MODELS.map(label => ({label}))},
            {type: 'dropdown', label: 'Debug view', property: [state, 'view'], children: DEBUG_VIEWS.map(v => ({label: v.label, value: v.id})), onChange: applyView},
            {type: 'slider', label: 'Distance range', hidden: () => state.view !== 'gap' && state.view !== 'inside', property: [state, 'gapRange'], bounds: [0.05, 10], stepSize: 0.05, onChange: () => {
                info.update(); viewer.setDirty()
            }},
            {type: 'slider', label: 'Exit range (px)', hidden: () => state.view !== 'exit', property: [state, 'exitRange'], bounds: [5, 800], stepSize: 5, onChange: () => {
                info.update(); viewer.setDirty()
            }},
            {type: 'slider', label: 'Source level', hidden: () => state.view !== 'source', property: [state, 'sourceLod'], bounds: [0, 12], stepSize: 0.25, onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Backdrop', property: [state, 'backdrop'], onChange: updateBackdrop},
            {type: 'checkbox', label: 'Auto rotate', property: [controls, 'autoRotate']},
        ],
        content: info.element,
    })

    applyView()
    await loadScene()
}

_testStart()
init().finally(_testFinish)
