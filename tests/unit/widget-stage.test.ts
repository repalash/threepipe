/**
 * The widget stage (`ViewerRenderManager.widgetStage`, `WidgetStagePass`): which objects go to the stage's camera layer
 * during a render and that their layers come back, when the pass draws, the jitter it takes off the camera, its place
 * in the pipeline, the priority and shader of its screen extension, the toggle and the disposal. No WebGL: a render
 * manager with the parts the pass uses.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

const BIT = () => 1 << tp.WidgetStagePass.LAYER

function renderManager() {
    const created: any[] = [], disposed: any[] = []
    const rm: any = {
        frameCount: 0,
        gbufferTarget: undefined,
        passes: [],
        composerTarget: {width: 64, height: 32},
        createTarget: (o: any) => {
            const t = new tp.WebGLRenderTarget(64, 32, o)
            t.options = o
            created.push(t)
            return t
        },
        disposeTarget: (t: any) => disposed.push(t),
        created, disposed,
    }
    return rm
}

function stagePass() {
    const rm = renderManager()
    const pass = new tp.WidgetStagePass(rm)
    pass.enabled = true
    return {pass, rm}
}

/** A scene with a widget, an object that opts in, normal objects, a light and a camera */
function scene() {
    const s = new tp.Scene()
    const camera = new tp.PerspectiveCamera(45, 2, 0.1, 100)
    camera.position.set(0, 0, 5)
    camera.updateMatrixWorld()
    s.renderCamera = camera

    const mesh = () => new tp.Mesh(new tp.BufferGeometry(), new tp.MeshBasicMaterial())
    const widget = new tp.Group()
    widget.isWidget = true
    const widgetMesh = mesh()
    const widgetLine = new tp.LineSegments(new tp.BufferGeometry(), new tp.LineBasicMaterial())
    widgetMesh.add(widgetLine) // a grandchild
    widget.add(widgetMesh)
    const keptOut = mesh() // a part of the widget drawn as other objects
    keptOut.userData.widgetStage = false
    const keptOutChild = mesh()
    keptOut.add(keptOutChild)
    widget.add(keptOut)
    const cameraInWidget = new tp.PerspectiveCamera()
    widget.add(cameraInWidget)
    s.add(widget)

    const byAssetType = new tp.Group()
    byAssetType.assetType = 'widget'
    const byAssetTypeMesh = mesh()
    byAssetType.add(byAssetTypeMesh)
    s.add(byAssetType)

    const optIn = mesh()
    optIn.userData.widgetStage = true
    const optInChild = new tp.Sprite()
    optIn.add(optInChild)
    s.add(optIn)

    const hidden = new tp.Group()
    hidden.isWidget = true
    hidden.visible = false
    const hiddenMesh = mesh()
    hidden.add(hiddenMesh)
    s.add(hidden)

    const otherLayer = mesh() // a widget part that the camera does not see
    otherLayer.layers.set(3)
    widget.add(otherLayer)

    const normal = mesh()
    s.add(normal)
    const light = new tp.DirectionalLight()
    s.add(light)
    const lightOtherLayer = new tp.PointLight()
    lightOtherLayer.layers.set(4)
    s.add(lightOtherLayer)

    return {s, camera, widget, widgetMesh, widgetLine, keptOut, keptOutChild, cameraInWidget, byAssetType, byAssetTypeMesh, optIn, optInChild,
        hidden, hiddenMesh, otherLayer, normal, light, lightOtherLayer}
}

const masks = (o: any) => {
    const r: Record<string, number> = {}
    for (const [k, v] of Object.entries(o)) if ((v as any).layers) r[k] = (v as any).layers.mask
    return r
}

describe('WidgetStagePass: layers during a render', {timeout}, () => {
    test('widget subtrees and opt-in objects move to the stage layer, the others stay', () => {
        const {pass} = stagePass()
        const o = scene()
        const before = masks(o)
        pass.beginRender(o.s)
        const bit = BIT()
        // hidden widget parts too: a widget can show them during the render (TransformControlsGizmo, in updateMatrixWorld)
        for (const k of ['widget', 'widgetMesh', 'widgetLine', 'byAssetType', 'byAssetTypeMesh', 'optIn', 'optInChild', 'hidden', 'hiddenMesh']) expect([k, o[k as 'widget'].layers.mask]).toEqual([k, bit])
        // kept out with userData.widgetStage false (and its children), cameras, the normal objects
        for (const k of ['keptOut', 'keptOutChild', 'cameraInWidget', 'normal', 's']) expect([k, o[k as 'widget'].layers.mask]).toEqual([k, before[k]])
        // not seen by the camera: no layer, so that the stage does not draw it either
        expect(o.otherLayer.layers.mask).toBe(0)
        // lights that the camera sees light the stage too
        expect(o.light.layers.mask).toBe(1 | bit)
        expect(o.lightOtherLayer.layers.mask).toBe(before.lightOtherLayer)
        // the camera of the render does not see them now, the stage camera does
        expect(o.widgetMesh.layers.test(o.camera.layers)).toBe(false)
        // meshes, lines, points and sprites that can draw
        expect(pass.objectCount).toBe(6)
        pass.endRender()
        expect(masks(o)).toEqual(before)
    })
    test('a widget part shown during the render (the gizmo of another transform mode) is in the stage', () => {
        const {pass} = stagePass()
        const o = scene()
        pass.beginRender(o.s)
        o.hidden.visible = true // as TransformControlsGizmo.updateMatrixWorld does after a mode change
        expect(o.hiddenMesh.layers.test(o.camera.layers)).toBe(false)
        pass.endRender()
    })
    test('a render camera that sees every layer does not see the stage layer during the render', () => {
        const {pass} = stagePass()
        const o = scene()
        o.camera.layers.enableAll()
        const all = o.camera.layers.mask
        pass.beginRender(o.s)
        expect(o.widgetMesh.layers.test(o.camera.layers)).toBe(false)
        expect(o.normal.layers.test(o.camera.layers)).toBe(true)
        pass.endRender()
        expect(o.camera.layers.mask).toBe(all)
    })

    test('nested renders move them once and the outer one puts them back', () => {
        const {pass} = stagePass()
        const o = scene()
        const before = masks(o)
        pass.beginRender(o.s)
        pass.beginRender(o.s)
        pass.endRender()
        expect(o.widgetMesh.layers.mask).toBe(BIT())
        pass.endRender()
        expect(masks(o)).toEqual(before)
    })

    test('off: nothing moves; turning it on and off between renders leaves the layers as they were', () => {
        const {pass} = stagePass()
        const o = scene()
        const before = masks(o)
        pass.enabled = false
        pass.beginRender(o.s)
        expect(masks(o)).toEqual(before)
        expect(pass.objectCount).toBe(0)
        pass.endRender()
        pass.enabled = true
        pass.beginRender(o.s)
        expect(o.widgetMesh.layers.mask).toBe(BIT())
        pass.endRender()
        pass.enabled = false
        expect(masks(o)).toEqual(before)
    })
})

describe('WidgetStagePass: when it draws', {timeout}, () => {
    function setup() {
        const {pass, rm} = stagePass()
        const o = scene()
        pass.beginRender(o.s)
        return {pass, rm, o}
    }

    test('the first frame after a reset, then not in the progressive frames', () => {
        const {pass, rm, o} = setup()
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(true)
        pass._hasContent = true // as after a draw
        rm.frameCount = 3
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(false)
        rm.frameCount = 0
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(true)
        pass.endRender()
    })

    test('a camera change, a projection change or a size change draws again', () => {
        const {pass, rm, o} = setup()
        pass.beforeRender(o.s, o.camera, rm)
        pass._hasContent = true
        rm.frameCount = 3
        o.camera.position.x = 1
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(true)
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(false)
        o.camera.fov = 30
        o.camera.updateProjectionMatrix()
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(true)
        rm.composerTarget = {width: 32, height: 32}
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._drawThisFrame).toBe(true)
        const other = o.camera.clone()
        pass.beforeRender(o.s, other, rm)
        expect(pass._drawThisFrame).toBe(true)
        pass.endRender()
    })

    test('the jitter of SSAAPlugin is not a change', () => {
        const {pass, rm, o} = setup()
        const ssaa = new tp.SSAAPlugin()
        pass.beforeRender(o.s, o.camera, rm)
        pass._hasContent = true
        for (let frame = 2; frame < 8; frame++) {
            rm.frameCount = frame
            ssaa._jitter(o.camera, {width: 64, height: 32}, frame, true)
            expect(o.camera.userData.__jittered).toBe(true)
            pass.beforeRender(o.s, o.camera, rm)
            expect(pass._drawThisFrame).toBe(false)
            ssaa._clearJitter(o.camera)
        }
        pass.endRender()
    })

    test('nothing to draw: no draw, and one draw to clear what was drawn', () => {
        const {pass, rm} = stagePass()
        const s = new tp.Scene()
        s.renderCamera = new tp.PerspectiveCamera()
        pass.beginRender(s)
        pass.beforeRender(s, s.renderCamera, rm)
        expect(pass._drawThisFrame).toBe(false)
        pass._hasContent = true
        pass.beforeRender(s, s.renderCamera, rm)
        expect(pass._drawThisFrame).toBe(true)
        pass.endRender()
    })

    test('the composited texture is a transparent 1x1 texture until something is drawn', () => {
        const {pass} = stagePass()
        expect(pass.texture.image.width).toBe(1)
        expect(Array.from(pass.texture.image.data)).toEqual([0, 0, 0, 0])
    })
})

describe('unjitterCamera', {timeout}, () => {
    const projection = (c: any) => Array.from(c.projectionMatrix.elements)

    test('without a view offset of its own: the view offset of the jitter is turned off, then back on', () => {
        const camera = new tp.PerspectiveCamera(45, 2, 0.1, 100)
        camera.updateProjectionMatrix()
        const clean = projection(camera)
        new tp.SSAAPlugin()._jitter(camera, {width: 64, height: 32}, 3, true)
        const jittered = projection(camera)
        expect(jittered).not.toEqual(clean)
        expect(camera.userData.__viewBeforeJitter).toBeUndefined()
        const restore = tp.unjitterCamera(camera)
        expect(projection(camera)).toEqual(clean)
        restore()
        expect(projection(camera)).toEqual(jittered)
        expect(camera.view.enabled).toBe(true)
    })

    test('with a view offset of its own (__viewBeforeJitter): only the jitter is taken off', () => {
        const camera = new tp.PerspectiveCamera(45, 2, 0.1, 100)
        camera.setViewOffset(128, 64, 32, 16, 64, 32) // a crop
        const crop = projection(camera)
        new tp.SSAAPlugin()._jitter(camera, {width: 64, height: 32}, 3, true)
        expect(camera.userData.__viewBeforeJitter).toEqual({offsetX: 32, offsetY: 16})
        const jittered = projection(camera)
        expect(jittered).not.toEqual(crop)
        const restore = tp.unjitterCamera(camera)
        expect(projection(camera)).toEqual(crop)
        expect(camera.view.offsetX).toBe(32)
        restore()
        expect(projection(camera)).toEqual(jittered)
    })

    test('not jittered: nothing to do', () => {
        const camera = new tp.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
        camera.setViewOffset(4, 4, 1, 1, 2, 2)
        expect(tp.unjitterCamera(camera)).toBeUndefined()
        expect(camera.view.enabled).toBe(true)
    })
})

describe('WidgetStagePass: the depth it tests against', {timeout}, () => {
    test('the GBuffer when a pass draws it in this frame, else the depth of the render pass', () => {
        const {pass, rm} = stagePass()
        const o = scene()
        const gbuffer = new tp.WebGLRenderTarget(4, 4)
        const gbufferPass: any = {passId: 'gbuffer', isGBufferRenderPass: true, enabled: true, target: () => gbuffer}
        rm.gbufferTarget = gbuffer
        rm.passes = [gbufferPass]
        pass.beginRender(o.s)
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._gbuffer).toBe(gbuffer)
        // the render pass gives its depth only when the GBuffer is not used
        let copied = 0
        pass._copyDepth = () => (copied++, new tp.Texture())
        pass.sceneDepth({} as any, new tp.WebGLRenderTarget(4, 4))
        expect(copied).toBe(0)
        gbufferPass.enabled = false // GBufferPlugin disabled: its depth is from an older frame
        pass.beforeRender(o.s, o.camera, rm)
        expect(pass._gbuffer).toBeUndefined()
        pass.sceneDepth({} as any, new tp.WebGLRenderTarget(4, 4))
        expect(copied).toBe(1)
        expect(pass._depthCopied).toBe(true)
        pass.endRender()
    })
})

describe('WidgetStagePass: pipeline', {timeout}, () => {
    const p = (passId: string, o: any = {}) => ({passId, ...o})
    const gbuffer = p('gbuffer', {before: ['render'], after: [], required: ['render']})
    const render = p('render')
    const screen = p('screen', {after: ['render'], required: ['render']})
    const progressive = p('progressive', {after: ['render'], before: ['screen'], required: ['render']})
    const gsplat = p('gsplat', {after: ['render', 'progressive'], before: ['screen'], required: ['render']})

    test('after the render and progressive passes, before the screen pass', () => {
        const {pass} = stagePass()
        expect(pass.passId).toBe('widgets')
        for (const passes of [[gbuffer, render, screen, progressive, pass], [pass, screen, render], [render, pass, gsplat, progressive, screen, gbuffer]]) {
            const order = tp.sortPasses(passes)
            const i = order.indexOf('widgets')
            expect(i).toBeGreaterThan(order.indexOf('render'))
            if (order.includes('progressive')) expect(i).toBeGreaterThan(order.indexOf('progressive'))
            expect(i).toBeLessThan(order.indexOf('screen'))
            expect(order.length).toBe(passes.length)
        }
    })

    test('draws into its own target: no swap of the composer buffers', () => {
        const {pass} = stagePass()
        expect(pass.needsSwap).toBe(false)
        pass.render({} as any, null, undefined)
        expect(pass.needsSwap).toBe(false)
    })
})

describe('WidgetStagePass: screen extension', {timeout}, () => {
    const ext = (priority: number, code: string) => ({
        priority, isCompatible: () => true, computeCacheKey: () => code,
        shaderExtender: (shader: any) => { shader.fragmentShader = tp.shaderReplaceString(shader.fragmentShader, '#glMarker', code + '\n', {prepend: true}) },
    })

    function screenShader() {
        return new tp.ScreenPass('').material.fragmentShader as string
    }

    test('priority: after tone mapping and a splat composite, before the outlines', () => {
        const {pass} = stagePass()
        expect(pass.screenExtension.priority).toBe(-100.75)
        const material: any = {materialExtensions: [], userData: {}, addEventListener: () => undefined, needsUpdate: false}
        const exts = [ext(-110, '//selectionOutline'), ext(-100, '//tonemap'), pass.screenExtension, ext(-101, '//outline'), ext(-100.5, '//splat'), ext(-50, '//vignette')]
        tp.MaterialExtender.RegisterExtensions(material, exts)
        const shader: any = {fragmentShader: screenShader(), vertexShader: '', uniforms: {}}
        tp.MaterialExtender.ApplyMaterialExtensions(material, shader, material.materialExtensions, {} as any)
        const at = (s: string) => shader.fragmentShader.indexOf(s)
        const order = ['//vignette', '//tonemap', '//splat', 'vec4 widgetStageColor', '//outline', '//selectionOutline', '#glMarker']
        for (let i = 1; i < order.length; i++) expect([order[i - 1], order[i], at(order[i - 1]) < at(order[i])]).toEqual([order[i - 1], order[i], true])
        expect(at('uniform sampler2D tWidgetStage')).toBeGreaterThan(-1)
        expect(at('uniform sampler2D tWidgetStage')).toBeLessThan(at('void main()'))
        // the alpha after the background clip of the screen pass, before the alpha test
        expect(at('float widgetStageAlpha')).toBeGreaterThan(at('diffuseColor.a = 0.0'))
        expect(at('float widgetStageAlpha')).toBeLessThan(at('#include <alphatest_fragment>'))
        expect(shader.uniforms.tWidgetStage).toBeDefined()
    })

    test('off: the shader is as without it', () => {
        const {pass} = stagePass()
        pass.enabled = false
        const source = screenShader()
        const shader: any = {fragmentShader: source, vertexShader: '', uniforms: {}}
        pass.screenExtension.shaderExtender(shader, {} as any, {} as any)
        expect(shader.fragmentShader).toBe(source)
        expect(pass.screenExtension.computeCacheKey()).toBe('0')
        pass.enabled = true
        expect(pass.screenExtension.computeCacheKey()).toBe('1')
    })

    test('the uniform is set before each draw (a program from the cache does not add it), and a toggle recompiles', () => {
        const {pass} = stagePass()
        const material: any = {uniforms: {tWidgetStage: {value: null}}, userData: {}}
        pass.screenExtension.__setDirty = () => { pass.screenExtension.updateVersion = (pass.screenExtension.updateVersion || 0) + 1 }
        pass.screenExtension.onObjectRender({} as any, material, {} as any)
        expect(material.uniforms.tWidgetStage.value).toBe(pass.texture)
        const v = pass.screenExtension.updateVersion
        pass.enabled = false
        pass.screenExtension.onObjectRender({} as any, material, {} as any)
        expect(pass.screenExtension.updateVersion).toBe(v + 1)
    })

    test('a screen shader without #glMarker cannot composite it', () => {
        expect(tp.WidgetStagePass.CanComposite(screenShader())).toBe(true)
        expect(tp.WidgetStagePass.CanComposite('void main() { gl_FragColor = vec4(1.); }')).toBe(false)
    })
})

describe('ViewerRenderManager.widgetStage', {timeout}, () => {
    function manager(webgl2 = true, shader = '#glMarker') {
        const {pass, rm} = stagePass()
        let rebuilt = 0, screenDirty = 0, shadows = 0
        pass.screenExtension.__setDirty = () => { pass.screenExtension.updateVersion = (pass.screenExtension.updateVersion || 0) + 1 }
        const m: any = {
            widgetPass: pass, widgetStage: true, isWebGL2: webgl2,
            screenPass: {material: {fragmentShader: shader}, setDirty: () => screenDirty++},
            rebuildPipeline: () => rebuilt++,
            shadowBudgetNeedsUpdate: () => shadows++,
            get counts() { return {rebuilt, screenDirty, shadows} },
        }
        return {m, pass, rm, toggle: (v: boolean) => { m.widgetStage = v; tp.ViewerRenderManager.prototype._widgetStageChanged.call(m) }}
    }

    test('turning it off disables the pass, frees its targets and recompiles the screen shader; on again enables it', () => {
        const {m, pass, rm, toggle} = manager()
        pass._getTarget()
        expect(rm.created.length).toBe(1)
        expect(rm.created[0].options).toMatchObject({samples: 4, sizeMultiplier: 1, colorSpace: tp.SRGBColorSpace, type: tp.UnsignedByteType})
        const v = pass.screenExtension.updateVersion || 0
        toggle(false)
        expect(pass.enabled).toBe(false)
        expect(rm.disposed).toEqual([rm.created[0]])
        expect(pass.target).toBeUndefined()
        expect(pass.screenExtension.updateVersion).toBe(v + 1)
        expect(m.counts).toEqual({rebuilt: 1, screenDirty: 1, shadows: 1})
        toggle(true)
        expect(pass.enabled).toBe(true)
        expect(m.counts).toEqual({rebuilt: 2, screenDirty: 2, shadows: 2})
    })

    test('stays off without WebGL2 or #glMarker in the screen shader', () => {
        const a = manager(false)
        a.pass.enabled = false
        a.toggle(true)
        expect(a.pass.enabled).toBe(false)
        const b = manager(true, 'void main() {}')
        b.pass.enabled = false
        b.toggle(true)
        expect(b.pass.enabled).toBe(false)
    })

    test('the pass frees its targets and its depth quad when disposed', () => {
        const {pass, rm} = stagePass()
        pass._getTarget()
        pass._depthQuad = {material: {dispose: () => rm.disposed.push('quadMaterial')}, dispose: () => rm.disposed.push('quad')}
        pass.dispose()
        expect(rm.disposed).toEqual([rm.created[0], 'quadMaterial', 'quad'])
        expect(pass.target).toBeUndefined()
    })
})

describe('GBufferRenderPass leaves out the objects the camera does not see', {timeout}, () => {
    test('their materials are not prepared for the GBuffer render', () => {
        const pass = new tp.GBufferRenderPass('gbuffer', new tp.WebGLRenderTarget(4, 4), new tp.MeshBasicMaterial())
        const s = new tp.Scene()
        const camera = new tp.PerspectiveCamera()
        const seen = new tp.Mesh(new tp.BufferGeometry(), new tp.MeshBasicMaterial())
        const unseen = new tp.Mesh(new tp.BufferGeometry(), new tp.MeshBasicMaterial())
        unseen.layers.set(tp.WidgetStagePass.LAYER)
        s.add(seen, unseen)
        pass.scene = s
        pass.camera = camera
        const prepared: any[] = []
        pass.preprocessMaterial = (m: any) => prepared.push(m)
        const renderer: any = {
            getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget: () => undefined,
            renderWithModes: () => undefined,
        }
        pass.render(renderer)
        expect(prepared).toEqual([seen.material])
    })
})
