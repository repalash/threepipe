import {
    AScreenPassExtensionPlugin,
    Color,
    CustomBlending,
    DoubleSide,
    GBufferPlugin,
    HalfFloatType,
    ICamera,
    IObject3D,
    IPipelinePass,
    IRenderManager,
    IScene,
    IWebGLRenderer,
    Material,
    Matrix3,
    MaxEquation,
    Mesh,
    MeshPhysicalMaterial,
    NearestFilter,
    NoBlending,
    Object3D,
    onChange,
    RenderPass,
    ShaderMaterial,
    Texture,
    ThreeViewer,
    uiColor,
    uiFolderContainer,
    uiSlider,
    uiToggle,
    Vector2,
    Vector3,
    WebGLRenderTarget,
} from 'threepipe'
import type {PickingPlugin} from 'threepipe'

// the PickingPlugin is looked up by its type name (the viewer has it as 'Picking' and 'PickingPlugin'), so this plugin
// does not import it, and a bundle without picking does not include it
const PICKING_TYPE = 'PickingPlugin'

/**
 * Selection Outline Plugin
 *
 * Draws the outline of the selected and hovered objects in the render pipeline, as in Figma or Blender.
 *
 * 1. A {@link SelectionMaskPass} renders the meshes of the selected and hovered objects into a half-float mask, with its
 *    own depth buffer: R = selected item, G = part inside that item, A = linear depth of the selection, B = the hover (the
 *    inverse of its own linear depth, 0 = none). The hover is a second draw, so a hovered object in front of the
 *    selection does not hide it, and the reverse.
 * 2. An extension of the screen pass reads the mask after tonemapping and draws an outer outline around each selected
 *    object and the hovered object. Options: anti-aliased edges ({@link antialias}), thin lines between the parts
 *    of an item ({@link parts}), a dashed outline where the selection is behind other objects ({@link xray}), a fill
 *    tint ({@link fill}), and a dim of all other objects ({@link dimOthers}).
 *
 * The objects come from the {@link PickingPlugin} when {@link followPicking} is on (the default; for the hover, turn on
 * `PickingPlugin.hoverEnabled`), else set {@link selected} and {@link hovered}. A change of the selection or the hover renders one more frame, it does not restart
 * the progressive render. Fat lines (`Line2`, `LineSegments2`) are in the mask with their own width.
 *
 * Requires the {@link GBufferPlugin} (the depth for the x-ray outline). Not saved with the viewer config.
 *
 * @category Plugins
 */
@uiFolderContainer('Selection Outline (Editor)')
export class SelectionOutlinePlugin extends AScreenPassExtensionPlugin {
    static readonly PluginType = 'SelectionOutlinePlugin'
    dependencies = [GBufferPlugin]
    serializeWithViewer = false

    @onChange(SelectionOutlinePlugin.prototype.setDirty)
    @uiToggle('Enabled')
        enabled = true

    /** Use the selection and the hover of the {@link PickingPlugin} */
    @onChange(SelectionOutlinePlugin.prototype._refreshPicking)
    @uiToggle('Follow picking')
        followPicking = true

    /** Outline the selected objects */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('Selected')
        outlineSelected = true

    /** Outline the hovered objects */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('Hover')
        outlineHover = true

    /** The outline color. Call {@link redraw} after a change in place (`color.set(...)`). */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiColor<SelectionOutlinePlugin>('Color', t => ({onChange: () => t?.redraw()}))
        color = new Color('#0d99ff')

    /** The hover outline color, by default a little lighter than {@link color}. Call {@link redraw} after a change in place. */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiColor<SelectionOutlinePlugin>('Hover color', t => ({onChange: () => t?.redraw()}))
        hoverColor = new Color('#209cf7')

    /** Outline width in CSS pixels. The hover outline is 3/4 of it, at least 1 px. */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiSlider('Width', [0.5, 6], 0.5)
        width = 2

    /** Thin lines between the parts of a selected object (see {@link partsOf}) */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('Parts')
        parts = true

    /** A dashed outline where the selection is behind other objects */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('X-ray')
        xray = true

    /** A light tint of the color inside the selection */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('Fill')
        fill = false

    /** Dim all the objects that are not selected */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
    @uiToggle('Dim others')
        dimOthers = false

    /**
     * Anti-aliased outline edges (the define `SEL_OUTLINE_AA` of the screen pass). Off by default.
     * - The outer edge fades over about 1 px at the distance {@link width} from the mask edge: the distance is found by a
     *   bisection along the edge normal (and 15 deg to each side of it in the outer 1 px), not only at the radii of the
     *   search rings, so the width is the same at each angle.
     * - The outline goes half a pixel into the edge of the object (its anti-aliased edge). The alpha there comes from the
     *   part of the 3x3 pixels around it in the mask, so the pixel steps of the mask do not show.
     *
     * Mask reads per pixel: 49 when off. When on, up to 63 in the outline and up to 79 in its outer 1 px.
     */
    @onChange(SelectionOutlinePlugin.prototype.setDirty)
    @uiToggle('Antialias')
        antialias = false

    /**
     * The parts of a selected object, for the lines between parts. Default: the children, below any chain of groups
     * with one child (the objects that a click inside the selection selects next).
     */
    @onChange(SelectionOutlinePlugin.prototype.redraw)
        partsOf: (object: IObject3D) => Object3D[] = (object) => {
            let o: Object3D = object
            while (o.children.length === 1) o = o.children[0]
            return o.children
        }

    readonly extraUniforms = {
        tSelectionMask: {value: null as Texture | null},
        selMaskSize: {value: new Vector2(1, 1)},
        selColor: {value: new Color()},
        selHoverColor: {value: new Color()},
        selWidth: {value: 2},
        selHoverWidth: {value: 1.5},
        selFill: {value: 0},
        selXray: {value: 1},
        selParts: {value: 0},
        selDim: {value: 0},
        selActive: {value: 0},
        selHasSel: {value: 0},
        selNearFar: {value: new Vector2(0.1, 1000)},
    }

    readonly extraDefines = {
        ['SEL_OUTLINE_AA']: () => this.antialias ? '1' : '0',
    } as const

    /** After tonemapping and the other extensions, so the colors are exact */
    priority = -110

    // the screen pass clears the alpha of the background after this patch (a transparent background): a pixel with
    // outline coverage is not background
    protected _shaderPatch = `diffuseColor = selectionOutline(diffuseColor);
#ifdef HAS_GBUFFER
if (selCoverage > 0.0) {
    isBackground = false;
    depth = clamp(depth, 0.0001, 0.99);
}
#endif`

    parsFragmentSnippet = () => this.isDisabled() ? '' : OUTLINE_GLSL

    private _selected: IObject3D[] = []
    private _hovered: IObject3D[] = []
    private _pass?: SelectionMaskPass
    private _target?: WebGLRenderTarget
    private _picking?: PickingPlugin
    /** The PickingPlugin whose selection widget this plugin turned off, see {@link _updatePickingWidget} */
    private _widgetHiddenOn?: PickingPlugin

    setDirty() {
        super.setDirty()
        this._updatePickingWidget()
    }

    /**
     * The outline replaces the selection widget (the box) of the {@link PickingPlugin}, as in `OutlinePlugin`: the widget
     * is off while this plugin outlines the selection, and on again when it stops (disabled, {@link outlineSelected} off,
     * removed). A selection that gets no outline keeps the widget: a camera, a light, a group without meshes, and a thin
     * line (`Line`, `LineSegments`: not a mesh). A fat line (`Line2`, `LineSegments2` with a `LineMaterial`) gets the
     * outline, so it has no widget.
     */
    private _updatePickingWidget() {
        const picking = this._picking
        const hide = !!picking && !!this._viewer && !this.isDisabled() && this.outlineSelected &&
            this._selected.some(hasMaskMesh)
        if (hide && picking!.widgetEnabled) {
            picking!.widgetEnabled = false
            this._widgetHiddenOn = picking
        } else if (!hide && this._widgetHiddenOn) {
            this._widgetHiddenOn.widgetEnabled = true
            this._widgetHiddenOn = undefined
        }
    }

    /** The selected objects. Set it when {@link followPicking} is off. */
    get selected(): IObject3D[] {
        return this._selected
    }
    set selected(objects: IObject3D[]) {
        if (sameObjects(objects, this._selected)) return
        this._selected = [...objects]
        this.redraw()
    }

    /** The hovered objects. Set it when {@link followPicking} is off. */
    get hovered(): IObject3D[] {
        return this._hovered
    }
    set hovered(objects: IObject3D[]) {
        if (sameObjects(objects, this._hovered)) return
        this._hovered = [...objects]
        this.redraw()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._pass = new SelectionMaskPass(() => this._target, selectionMaskMaterial())
        this._pass.getItems = () => this.maskItems()
        viewer.renderManager.registerPass(this._pass)
        viewer.addEventListener('preRender', this._preRender)
        viewer.renderManager.addEventListener('preRender', this._onRender)
        // the PickingPlugin can be added before or after this plugin, removed and replaced
        viewer.addPluginListener('add', this._onPickingAdded, PICKING_TYPE)
        viewer.addPluginListener('remove', this._onPickingRemoved, PICKING_TYPE)
        this._refreshPicking()
    }

    onRemove(viewer: ThreeViewer) {
        this._setPicking(undefined)
        viewer.removePluginListener('add', this._onPickingAdded)
        viewer.removePluginListener('remove', this._onPickingRemoved)
        viewer.removeEventListener('preRender', this._preRender)
        viewer.renderManager.removeEventListener('preRender', this._onRender)
        if (this._pass) {
            viewer.renderManager.unregisterPass(this._pass)
            this._pass.dispose()
        }
        if (this._target) viewer.renderManager.disposeTarget(this._target)
        this._pass = undefined
        this._target = undefined
        super.onRemove(viewer)
    }

    /**
     * The meshes in the mask and their data: x = selected item (1-based, 0 = not selected), y = part inside the item
     * (1-based, 0 = none), z = 1 when hovered. The ids count from 1 to 2048 and start again at 1, as the half-float mask
     * holds integers exactly up to 2048: two parts or items next in order always differ, and two with the same id are
     * 2048 apart.
     */
    maskItems(): Map<Object3D, Vector3> {
        const items = new Map<Object3D, Vector3>()
        if (!this._isActive()) return items
        const sel = this.outlineSelected ? this._selected : []
        sel.forEach((o, i) => {
            // the 1-based index of each part, so a mesh finds its part in the depth of the tree, not the count of parts
            const parts = new Map<Object3D, number>()
            this.partsOf(o).forEach((p, j) => {
                if (!parts.has(p)) parts.set(p, maskId(j))
            })
            o.traverseVisible(m => {
                if (!isMaskMesh(m)) return
                let p: Object3D | null = m
                while (p && p !== o && !parts.has(p)) p = p.parent
                const part = p && p !== o ? parts.get(p) ?? 0 : 0
                items.set(m, new Vector3(maskId(i), part, 0))
            })
        })
        const hovers = this.outlineHover ? this._hovered : []
        for (const h of hovers) {
            if (this.outlineSelected && this._selected.includes(h)) continue
            h.traverseVisible(m => {
                if (!isMaskMesh(m)) return
                const v = items.get(m)
                if (v) v.z = 1
                else items.set(m, new Vector3(0, 0, 1))
            })
        }
        return items
    }

    private _isActive() {
        return !this.isDisabled() && (this.outlineSelected || this.outlineHover)
    }

    /**
     * Renders one more frame, without a restart of the progressive render: the outline is drawn over the final image.
     * The mask is drawn again in that frame. The plugin calls it when the selection, the hover or a setting changes.
     * Call it after a change of the selected objects that renders without a reset of the render (`viewer.setDirty()` and
     * the `setDirty` of an object reset it), else the mask of the last change stays until the next reset.
     */
    redraw() {
        if (this._pass) this._pass.needsUpdate = true
        this._viewer?.renderManager.setDirty()
        this._updatePickingWidget()
    }

    private _refreshPicking() {
        this._setPicking(this.followPicking ? this._viewer?.getPlugin<PickingPlugin>(PICKING_TYPE) : undefined)
    }

    private _setPicking(picking: PickingPlugin | undefined) {
        if (picking === this._picking) return
        if (this._widgetHiddenOn) {
            this._widgetHiddenOn.widgetEnabled = true
            this._widgetHiddenOn = undefined
        }
        this._picking?.removeEventListener('selectedObjectChanged', this._onPickingSelection)
        this._picking?.removeEventListener('hoverObjectChanged', this._onPickingHover)
        this._picking = picking
        picking?.addEventListener('selectedObjectChanged', this._onPickingSelection)
        picking?.addEventListener('hoverObjectChanged', this._onPickingHover)
        this._onPickingSelection()
        this._onPickingHover({object: null})
        this._updatePickingWidget()
    }

    private _onPickingAdded = () => this._refreshPicking()
    // the removed plugin is still the one getPlugin returns at this point
    private _onPickingRemoved = () => this._setPicking(undefined)

    private _onPickingSelection = () => {
        if (!this._picking) return
        this.selected = this._picking.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
    }

    private _onPickingHover = (e: {object: IObject3D | null}) => {
        if (!this._picking) return
        this.hovered = e.object ? [e.object] : []
    }

    /**
     * The mask target, a full size half-float target with a depth buffer. It is made in the first frame with a selection
     * or a hover, so a viewer that has the plugin and never selects does not hold it.
     */
    private _createTarget(viewer: ThreeViewer) {
        const target = viewer.renderManager.createTarget<WebGLRenderTarget>({
            type: HalfFloatType,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            depthBuffer: true,
        })
        target.texture.name = 'selectionMask'
        return target
    }

    private _preRender = () => {
        if (!this._viewer) return
        const u = this.extraUniforms
        const hasSel = this.outlineSelected && this._selected.length > 0
        const active = this._isActive() && (hasSel || this.outlineHover && this._hovered.length > 0)
        if (active && !this._target) this._target = this._createTarget(this._viewer)
        if (this._pass) {
            // the frames in which the pass was off can have changed the scene without a redraw
            if (active && !this._pass.enabled) this._pass.needsUpdate = true
            this._pass.enabled = active
        }
        if (!this._target) return
        u.selActive.value = active ? 1 : 0
        u.selHasSel.value = hasSel ? 1 : 0
        u.tSelectionMask.value = this._target.texture
        u.selMaskSize.value.set(this._target.width, this._target.height)
        u.selColor.value.copy(this.color)
        u.selHoverColor.value.copy(this.hoverColor)
        const scale = this._viewer.renderManager.renderScale
        u.selWidth.value = this.width * scale
        u.selHoverWidth.value = Math.max(1, this.width * 0.75) * scale
        u.selFill.value = this.fill ? 0.12 : 0
        u.selXray.value = this.xray ? 1 : 0
        u.selParts.value = this.parts ? 0.6 : 0
        u.selDim.value = this.dimOthers ? 0.55 : 0
        this._viewer.renderManager.screenPass.material.uniformsNeedUpdate = true
    }

    // each render of the render manager, also of a VirtualCamerasPlugin camera: the x-ray test uses the near and far of
    // the camera that renders, as the mask depth and the gbuffer depth do
    private _onRender = (e: {scene: IScene}) => {
        const camera = e.scene.renderCamera
        if (!camera || !this._viewer) return
        this.extraUniforms.selNearFar.value.set(camera.near, camera.far)
        this._viewer.renderManager.screenPass.material.uniformsNeedUpdate = true
    }
}

/**
 * Renders the meshes of {@link SelectionOutlinePlugin} into its mask target, with their item data and linear depth.
 * The meshes are drawn on {@link SelectionMaskPass.Layer} during the pass.
 *
 * The mask is kept between frames: the pass draws it in the first frame after a reset of the render (a change of the
 * scene or the camera), after {@link needsUpdate} is set, for another camera, or after a resize of the target. So the
 * frames of a progressive render do not draw the meshes again, and after a reset the mask is the one of the first
 * frame, which the SSAAPlugin does not jitter.
 */
export class SelectionMaskPass extends RenderPass implements IPipelinePass<'selectionMask'> {
    readonly passId = 'selectionMask'
    before = ['render']
    after = ['gbuffer']
    required = ['render']
    enabled = true
    /** Draw the mask in the next render. Set it after a change that does not reset the render (the selection, the hover). */
    needsUpdate = true
    declare scene?: IScene
    declare camera?: ICamera
    declare overrideMaterial: ShaderMaterial
    getItems: () => Map<Object3D, Vector3> = () => new Map()
    private _items = new Map<Object3D, Vector3>()
    // the camera and the target size of the last mask
    private _maskCamera?: ICamera
    private _maskWidth = 0
    private _maskHeight = 0
    /** The camera layer that the pass renders */
    static Layer = 7

    constructor(public target: () => WebGLRenderTarget | undefined, material: ShaderMaterial) {
        super(undefined, undefined, material, new Color(0, 0, 0), 1)
        material.onBeforeRender = (_r, _s, _c, _g, object, group) => {
            const d = this._items.get(object)
            if (d) material.uniforms.itemData.value.copy(d)
            // an object that is on the layer but not in this draw (not selected, or not hovered in the hover draw) writes
            // nothing
            material.uniforms.maskSkip.value = d && (this._hoverDraw ? d.z > 0 : d.x > 0) ? 0 : 1
            // a mesh with a material array: the material of the geometry group drawn now (three types this argument as
            // a Group object, but the renderer passes the geometry group)
            const own = (object as Mesh).material
            const index = (group as unknown as {materialIndex?: number} | null)?.materialIndex ?? 0
            setMaskAlpha(material, Array.isArray(own) ? own[index] : own)
            material.uniformsNeedUpdate = true
        }
    }

    beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager) {
        this.scene = scene
        this.camera = camera
        // the first frame after a reset: the scene or the camera changed
        if (renderManager.frameCount === 0) this.needsUpdate = true
        camera.updateShaderProperties(this.overrideMaterial)
    }

    render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget | null, _1?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
        const target = this.target()
        if (!this.scene || !this.camera || !target) return
        if (!this.needsUpdate && this.camera === this._maskCamera && target.width === this._maskWidth && target.height === this._maskHeight) return
        this.needsUpdate = false
        this._maskCamera = this.camera
        this._maskWidth = target.width
        this._maskHeight = target.height
        const t = renderer.getRenderTarget()
        const face = renderer.getActiveCubeFace()
        const mip = renderer.getActiveMipmapLevel()
        this._items = this.getItems()
        if (!this._items.size) {
            const c = renderer.getClearColor(new Color())
            const a = renderer.getClearAlpha()
            renderer.setRenderTarget(target)
            renderer.setClearColor(0x000000, 1)
            renderer.clear(true, true)
            renderer.setClearColor(c, a)
        } else {
            const layer = SelectionMaskPass.Layer
            // the layer masks before the pass: an object that is on the layer already keeps it
            const masks = new Map<Object3D, number>()
            for (const o of this._items.keys()) masks.set(o, o.layers.mask)
            // fat lines are instanced quads that only a line shader turns into lines: give them a line-shaped mask material
            // the forced material that each line had before (a plugin can set one for the whole frame, like the line view
            // override of ViewOverridesPlugin), put back after the mask
            const lines = new Map<Object3D, Material | undefined>()
            const materials: ShaderMaterial[] = [this.overrideMaterial]
            for (const o of this._items.keys()) {
                const line = o as any
                const lm = line.isLine2 || line.isLineSegments2 ? line.currentMaterial ?? line.material : null
                if (!lm?.isLineMaterial) continue
                lines.set(o, line.forcedOverrideMaterial)
                line.forcedOverrideMaterial = this._lineMask(lm)
                materials.push(line.forcedOverrideMaterial)
            }
            const mask = this.camera.layers.mask
            this.camera.layers.set(layer)
            // the selection, then the hover: two draws, so neither hides the other where they overlap
            let hasHover = false
            for (const d of this._items.values()) hasHover = hasHover || d.z > 0
            this._draw(renderer, masks, materials, false, () => super.render(renderer, writeBuffer as any, target, deltaTime as any, maskActive as any))
            if (hasHover) this._draw(renderer, masks, materials, true, () => super.render(renderer, writeBuffer as any, target, deltaTime as any, maskActive as any))
            for (const [o, m] of masks) o.layers.mask = m
            for (const [o, m] of lines) {
                if (m === undefined) delete (o as any).forcedOverrideMaterial
                else (o as any).forcedOverrideMaterial = m
            }
            this.camera.layers.mask = mask
        }
        renderer.setRenderTarget(t, face, mip)
    }

    // true during the hover draw
    private _hoverDraw = false

    /**
     * One draw of the mask. The selection draw writes the item, the part and the depth, with the depth test. The hover
     * draw writes only B, the inverse of the hover's depth, with max blending and no depth test: the nearest hover
     * surface is the largest value, and R, G and A (0 in the hover output) keep the selection.
     */
    private _draw(renderer: IWebGLRenderer, masks: Map<Object3D, number>, materials: ShaderMaterial[], hover: boolean, render: () => void) {
        const layer = SelectionMaskPass.Layer
        for (const [o, m] of masks) {
            const d = this._items.get(o)
            o.layers.mask = m
            if (d && (hover ? d.z > 0 : d.x > 0)) o.layers.enable(layer)
            else o.layers.disable(layer)
        }
        for (const m of materials) {
            if (m.uniforms.maskHover) m.uniforms.maskHover.value = hover ? 1 : 0
            m.blending = hover ? CustomBlending : NoBlending
            m.blendEquation = MaxEquation
            m.depthTest = m.depthWrite = !hover
        }
        this._hoverDraw = hover
        const clear = this.clear
        if (hover) this.clear = false
        renderer.renderWithModes({
            shadowMapRender: false,
            backgroundRender: false,
            opaqueRender: true,
            transparentRender: true,
            // glass (transmission > 0) is in the transmissive list: draw it with the mask material too.
            // true, not undefined: the renderer draws the list without its transmission pre-pass
            transmissionRender: true,
            mainRenderPass: false,
        }, render)
        this.clear = clear
        this._hoverDraw = false
    }

    /** The mask of each line material; a mask is disposed with its line material, and all with the pass */
    private _lineMasks = new Map<Material, ShaderMaterial>()

    private _lineDisposed = (e: {target: Material}) => {
        e.target.removeEventListener('dispose', this._lineDisposed)
        this._lineMasks.get(e.target)?.dispose()
        this._lineMasks.delete(e.target)
    }

    /**
     * The line material's own shaders (thick quads; the dash gaps, the caps and the world-unit shaping discard the same
     * fragments) with the mask output; shares its uniforms (width, resolution, dashes)
     */
    private _lineMask(lm: ShaderMaterial) {
        let m = this._lineMasks.get(lm)
        if (!m) {
            m = new ShaderMaterial({
                uniforms: {...lm.uniforms, itemData: {value: new Vector3()}, cameraNearFar: {value: new Vector2(0.1, 1000)}, cameraOrtho: {value: 0}, maskHover: {value: 0}},
                defines: {...lm.defines},
                vertexShader: lm.vertexShader,
                fragmentShader: lineMaskFragment(lm.fragmentShader),
                blending: NoBlending,
                clipping: lm.clipping,
            })
            m.allowOverride = false
            const mask = m
            m.onBeforeRender = (_r, _s, camera, _g, object) => {
                const d = this._items.get(object)
                if (d) mask.uniforms.itemData.value.copy(d)
                const cam = camera as any
                mask.uniforms.cameraNearFar.value.set(cam.near, cam.far)
                mask.uniforms.cameraOrtho.value = cam.isOrthographicCamera ? 1 : 0
                mask.uniformsNeedUpdate = true
            }
            this._lineMasks.set(lm, m)
            lm.addEventListener('dispose', this._lineDisposed)
        }
        // the line's defines change with its options (dashed, world units, vertex colors): the mask follows them
        if (!sameDefines(m.defines, lm.defines)) {
            m.defines = {...lm.defines}
            m.needsUpdate = true
        }
        return m
    }

    dispose() {
        this.scene = undefined
        this.camera = undefined
        this._maskCamera = undefined
        this._items.clear()
        this.overrideMaterial.dispose()
        this._lineMasks.forEach((m, lm) => {
            lm.removeEventListener('dispose', this._lineDisposed)
            m.dispose()
        })
        this._lineMasks.clear()
        super.dispose?.()
    }
}

/**
 * The material of the mask pass of meshes. It writes the item data and the linear depth, and is cut as the mesh is
 * in its own render: by the global clipping planes of the renderer, and by the alpha of the mesh's material.
 */
export function selectionMaskMaterial() {
    return new ShaderMaterial({
        uniforms: {
            cameraNearFar: {value: new Vector2(0.1, 100)},
            itemData: {value: new Vector3()},
            maskHover: {value: 0},
            ...maskAlphaUniforms(),
        },
        vertexShader: MASK_VERT,
        fragmentShader: MASK_FRAG,
        side: DoubleSide,
        // the renderer's clipping planes: a mesh cut in the render is cut in the mask
        clipping: true,
    })
}

/** Uniforms for the alpha of the object's own material, so a mesh that is cut by its texture is cut in the mask too */
function maskAlphaUniforms() {
    return {
        maskSkip: {value: 0},
        maskOpacity: {value: 1},
        maskMap: {value: null as Texture | null},
        maskUseMap: {value: 0},
        maskMapUvTransform: {value: new Matrix3()},
        maskMapChannel: {value: 0},
        maskAlphaMap: {value: null as Texture | null},
        maskUseAlphaMap: {value: 0},
        maskAlphaMapUvTransform: {value: new Matrix3()},
        maskAlphaMapChannel: {value: 0},
        maskAlphaCut: {value: 0.5},
        maskDisplacementMap: {value: null as Texture | null},
        maskUseDisplacementMap: {value: 0},
        maskDisplacementMapUvTransform: {value: new Matrix3()},
        maskDisplacementMapChannel: {value: 0},
        maskDisplacementScale: {value: 1},
        maskDisplacementBias: {value: 0},
    }
}

/**
 * The alpha of a material as in its own render (transparent or alpha test): `opacity`, times the alpha of `map`, times
 * the green channel of `alphaMap`, cut at `alphaTest` (or 0.5). Also its displacement map.
 */
function setMaskAlpha(mask: ShaderMaterial, material: Material | undefined) {
    const m = material as MeshPhysicalMaterial | undefined
    const u = mask.uniforms
    const cut = m?.alphaTest || 0
    const useAlpha = !!m && (m.transparent || cut > 0)
    // the render multiplies the alpha by the opacity before the alpha test too, also when not transparent
    u.maskOpacity.value = useAlpha ? m.opacity : 1
    setMaskTexture(u.maskMap, u.maskUseMap, u.maskMapUvTransform, u.maskMapChannel, useAlpha ? m.map : null)
    setMaskTexture(u.maskAlphaMap, u.maskUseAlphaMap, u.maskAlphaMapUvTransform, u.maskAlphaMapChannel, useAlpha ? m.alphaMap : null)
    u.maskAlphaCut.value = cut > 0 ? cut : 0.5
    // the displaced surface, as in the render and the gbuffer
    const disp = m?.displacementMap ?? null
    setMaskTexture(u.maskDisplacementMap, u.maskUseDisplacementMap, u.maskDisplacementMapUvTransform, u.maskDisplacementMapChannel, disp)
    u.maskDisplacementScale.value = m?.displacementScale ?? 1
    u.maskDisplacementBias.value = m?.displacementBias ?? 0
}

/** Sets a texture of the mask alpha with its UV transform and its UV set (`channel`: uv, uv1, uv2 or uv3) */
function setMaskTexture(tex: {value: Texture | null}, use: {value: number}, uvTransform: {value: Matrix3}, channel: {value: number}, t: Texture | null) {
    tex.value = t
    use.value = t ? 1 : 0
    if (t) {
        if (t.matrixAutoUpdate) t.updateMatrix()
        uvTransform.value.copy(t.matrix)
        channel.value = t.channel ?? 0
    }
}

/** The mask id (1 to 2048, then 1 again) of a 0-based index: a half float holds the integers exactly up to 2048 */
function maskId(index: number) {
    return index % 2048 + 1
}

/**
 * A mesh with a geometry: the objects that the mask pass draws. A fat line (instanced quads) only with a `LineMaterial`,
 * which its line mask needs (see `_lineMask`)
 */
function isMaskMesh(o: Object3D) {
    const m = o as any
    if (!m.geometry || !m.isMesh) return false
    return !(m.isLine2 || m.isLineSegments2) || !!(m.currentMaterial ?? m.material)?.isLineMaterial
}

/** Whether the object or a visible child of it is in the mask (stops at the first one) */
function hasMaskMesh(o: Object3D): boolean {
    return o.visible && (isMaskMesh(o) || o.children.some(hasMaskMesh))
}

/** The same shader defines (keys and values) */
function sameDefines(a: Record<string, any> = {}, b: Record<string, any> = {}) {
    const ka = Object.keys(a)
    return ka.length === Object.keys(b).length && ka.every(k => k in b && a[k] === b[k])
}

/** The same objects in the same order */
function sameObjects(a: IObject3D[], b: IObject3D[]) {
    return a.length === b.length && a.every((o, i) => o === b[i])
}

const MASK_VERT = /* glsl */`
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
// the UV sets that a texture can use (Texture.channel); this material does not define USE_UV1..3, so three does not declare them
#ifndef USE_UV1
attribute vec2 uv1;
#endif
#ifndef USE_UV2
attribute vec2 uv2;
#endif
#ifndef USE_UV3
attribute vec2 uv3;
#endif
uniform mat3 maskMapUvTransform;
uniform float maskMapChannel;
uniform mat3 maskAlphaMapUvTransform;
uniform float maskAlphaMapChannel;
uniform sampler2D maskDisplacementMap;
uniform float maskUseDisplacementMap;
uniform mat3 maskDisplacementMapUvTransform;
uniform float maskDisplacementMapChannel;
uniform float maskDisplacementScale;
uniform float maskDisplacementBias;
varying vec3 vViewPosition;
varying vec2 vMaskMapUv;
varying vec2 vMaskAlphaMapUv;
vec2 maskUv(float channel) {
    return channel < 0.5 ? uv : channel < 1.5 ? uv1 : channel < 2.5 ? uv2 : uv3;
}
void main() {
    // the UV set and the transform of each texture, as in the material
    vMaskMapUv = (maskMapUvTransform * vec3(maskUv(maskMapChannel), 1.)).xy;
    vMaskAlphaMapUv = (maskAlphaMapUvTransform * vec3(maskUv(maskAlphaMapChannel), 1.)).xy;
    // the transform of each object of a BatchedMesh, used by project_vertex
    #include <batching_vertex>
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    // the displacement map of the material moves the vertices along the normal, as in the render
    if (maskUseDisplacementMap > 0.5) {
        vec2 dUv = (maskDisplacementMapUvTransform * vec3(maskUv(maskDisplacementMapChannel), 1.)).xy;
        transformed += normalize(objectNormal) * (texture2D(maskDisplacementMap, dUv).x * maskDisplacementScale + maskDisplacementBias);
    }
    #include <project_vertex>
    #include <clipping_planes_vertex>
    vViewPosition = - mvPosition.xyz;
}
`

const MASK_FRAG = /* glsl */`
#include <clipping_planes_pars_fragment>
uniform vec2 cameraNearFar;
uniform vec3 itemData;
uniform float maskHover;
uniform float maskSkip;
uniform float maskOpacity;
uniform sampler2D maskMap;
uniform float maskUseMap;
uniform sampler2D maskAlphaMap;
uniform float maskUseAlphaMap;
uniform float maskAlphaCut;
varying vec3 vViewPosition;
varying vec2 vMaskMapUv;
varying vec2 vMaskAlphaMapUv;
void main() {
    if (maskSkip > 0.5) discard;
    // the renderer's clipping planes, as in the render
    #include <clipping_planes_fragment>
    // the alpha of the object's own material: a mesh cut by its texture is cut here too
    // as in the material: the alpha of map times the green channel of alphaMap
    float alpha = maskOpacity;
    if (maskUseMap > 0.5) alpha *= texture2D(maskMap, vMaskMapUv).a;
    if (maskUseAlphaMap > 0.5) alpha *= texture2D(maskAlphaMap, vMaskAlphaMapUv).g;
    if (alpha < maskAlphaCut) discard;
    // same linear depth as the gbuffer: (viewZ - near) / (far - near)
    float d = clamp((vViewPosition.z - cameraNearFar.x) / (cameraNearFar.y - cameraNearFar.x), 0., 1.);
    // the hover draw (max blended): only B, the inverse of the depth, so the nearest surface is the largest
    gl_FragColor = maskHover > 0.5 ? vec4(0., 0., 1. / (d + 1e-4), 0.) : vec4(itemData.xy, 0., d);
}
`

const LINE_MASK_PARS = /* glsl */`
#include <packing>
uniform vec2 cameraNearFar;
uniform vec3 itemData;
uniform float cameraOrtho;
uniform float maskHover;
`

const LINE_MASK_OUTPUT = /* glsl */`
    // the line shader has no view position varying: the depth comes from the fragment depth
    float maskViewZ = cameraOrtho > 0.5 ?
        -orthographicDepthToViewZ(gl_FragCoord.z, cameraNearFar.x, cameraNearFar.y) :
        -perspectiveDepthToViewZ(gl_FragCoord.z, cameraNearFar.x, cameraNearFar.y);
    float maskDepth = clamp((maskViewZ - cameraNearFar.x) / (cameraNearFar.y - cameraNearFar.x), 0., 1.);
    gl_FragColor = maskHover > 0.5 ? vec4(0., 0., 1. / (maskDepth + 1e-4), 0.) : vec4(itemData.xy, 0., maskDepth);
`

/**
 * The fragment shader of the line mask: the line material's own, up to its coverage (as the line depth materials in
 * `src/utils/line-material.ts`), then the mask output. A shader without that point gets the mask output alone.
 */
export function lineMaskFragment(lineFragment: string) {
    const coverage = '#include <logdepthbuf_fragment>'
    const [pars, main] = lineFragment.split('void main()')
    if (main === undefined || !main.includes(coverage)) return LINE_MASK_PARS + 'void main() {' + LINE_MASK_OUTPUT + '}\n'
    return pars + LINE_MASK_PARS + 'void main()' + main.split(coverage)[0] + LINE_MASK_OUTPUT + '}\n'
}

const OUTLINE_GLSL = /* glsl */`
uniform sampler2D tSelectionMask;
uniform vec2 selMaskSize;
uniform vec3 selColor;
uniform vec3 selHoverColor;
uniform float selWidth;
uniform float selHoverWidth;
uniform float selFill;
uniform float selXray;
uniform float selParts;
uniform float selDim;
uniform float selActive;
uniform float selHasSel;
uniform vec2 selNearFar;

// the alpha of the outline at this pixel, set by selectionOutline
float selCoverage = 0.0;

// the distance of no hit in the outline search: larger than any tap radius (the width times the render scale)
const float selNoHit = 1.0e4;

// paints a color with alpha a over dst (straight alpha), so the outline shows on a transparent background too
vec4 selOver(vec4 dst, vec3 c, float a) {
    float outA = a + dst.a * (1.0 - a);
    if (outA <= 0.0) return vec4(dst.rgb, 0.0);
    selCoverage = max(selCoverage, a);
    return vec4((c * a + dst.rgb * dst.a * (1.0 - a)) / outA, outA);
}

// true when the masked surface at uv is hidden by another object in the scene. Both depths are
// (viewZ - near) / (far - near). The tolerance is 0.5% of the view distance (the depth step of a sloped surface across
// a pixel, and the precision of the two buffers), not of far - near, so a wide clipping range does not hide occlusion.
// the linear depth of the hover from the B channel of the mask (B > 0.5 where hovered)
float selHoverDepth(float b) {
    return 1.0 / b - 1e-4;
}

float selHidden(vec2 uv, float maskDepth) {
    float range = selNearFar.y - selNearFar.x;
    float viewZ = selNearFar.x + maskDepth * range;
    return getDepth(uv) < maskDepth - 0.005 * abs(viewZ) / range ? 1.0 : 0.0;
}

#if SEL_OUTLINE_AA
// the bisection steps along the edge normal: the distance to the mask edge to 1/16 of the ring spacing
const int selAaSteps = 4;

// true when the mask sample s is a hit of the search at a pixel with the item cSel and the hover cHov: another item drawn
// over this one (the selection), or the hover where this pixel is not hovered
bool selIsHit(vec4 s, float cSel, float cHov, bool hover) {
    if (hover) return cHov < 0.5 && s.b > 0.5;
    float sSel = floor(s.r + 0.5);
    return sSel > 0.5 && sSel != cSel && (cSel < 0.5 || sSel > cSel);
}

// the part of a pixel in the outline band from min(0.5, width) inside the edge to width outside it, for the distance s of
// the pixel center to the edge (outward)
float selBand(float s, float width) {
    return clamp(min(s + 0.5, width) - max(s - 0.5, -min(0.5, width)), 0.0, 1.0);
}

// the distance in pixels to the edge of the hits along dir, by bisection between lo (no hit) and hi (a hit). n gets the uv
// and the mask depth of the nearest hit
float selBisect(vec2 dir, float lo, float hi, float cSel, float cHov, bool hover, vec2 px, inout vec3 n) {
    for (int k = 0; k < selAaSteps; k++) {
        float m = 0.5 * (lo + hi);
        vec2 uv = vUv + dir * m * px;
        vec4 s = texture2D(tSelectionMask, uv);
        if (selIsHit(s, cSel, cHov, hover)) {
            hi = m;
            n = vec3(uv, hover ? selHoverDepth(s.b) : s.a);
        } else {
            lo = m;
        }
    }
    return 0.5 * (lo + hi);
}

// the distance in pixels to the edge of the hits, between the radius lo (no hit) and the radius hi of the nearest hits.
// Along the sum of the directions of those hits (about the edge normal), else the direction of the first one. That
// direction can be 15 deg off the normal (the taps are 30 deg apart), so in the outer 1 px of the outline (from width -
// 0.5) the distance is also found 15 deg to each side, and the smallest is taken. n gets the uv and the mask depth of
// the nearest hit
float selEdgeDistance(vec2 sum, vec2 first, float lo, float hi, float width, float cSel, float cHov, bool hover, vec2 px, inout vec3 n) {
    vec2 dir = first;
    if (dot(sum, sum) > 1e-4) {
        vec2 d = normalize(sum);
        vec2 uv = vUv + d * hi * px;
        vec4 s = texture2D(tSelectionMask, uv);
        if (selIsHit(s, cSel, cHov, hover)) {
            dir = d;
            n = vec3(uv, hover ? selHoverDepth(s.b) : s.a);
        }
    }
    float t = selBisect(dir, lo, hi, cSel, cHov, hover, px, n);
    if (t > width - 0.5) {
        // cos and sin of 15 deg
        const vec2 cs = vec2(0.9659258, 0.2588190);
        vec3 n1 = n, n2 = n;
        float t1 = selBisect(vec2(dir.x * cs.x - dir.y * cs.y, dir.x * cs.y + dir.y * cs.x), lo, hi, cSel, cHov, hover, px, n1);
        float t2 = selBisect(vec2(dir.x * cs.x + dir.y * cs.y, dir.y * cs.x - dir.x * cs.y), lo, hi, cSel, cHov, hover, px, n2);
        if (t1 < t) {
            t = t1;
            n = n1;
        }
        if (t2 < t) {
            t = t2;
            n = n2;
        }
    }
    return t;
}
#endif

vec4 selectionOutline(in vec4 color) {
    if (selActive < 0.5) return color;
    vec2 px = 1.0 / selMaskSize;
    vec4 c = texture2D(tSelectionMask, vUv);
    float cSel = floor(c.r + 0.5);
    float cPart = floor(c.g + 0.5);
    float cHov = step(0.5, c.b);
    vec4 col = color;
    float dash = mod(floor((gl_FragCoord.x + gl_FragCoord.y) / 3.0), 2.0);

    // dim everything outside the selection
    if (selDim > 0.0 && selHasSel > 0.5 && cSel < 0.5) {
        float l = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
        col.rgb = mix(col.rgb, vec3(l) * 0.6 + 0.25, selDim);
    }

    // fill tint inside the selection (fainter where hidden)
    if (cSel > 0.5 && selFill > 0.0) {
        float hid = selHidden(vUv, c.a);
        col.rgb = mix(col.rgb, selColor, selFill * (hid > 0.5 ? 0.5 * selXray : 1.0));
    }

    // search around the pixel for the nearest different id. Rings of 12 taps.
    float maxR = max(selWidth, selHoverWidth) + 0.5;
#if SEL_OUTLINE_AA
    // the last ring past the outer edge by 1 / cos(15 deg): an edge inside the outline is hit there also between two taps
    // (the taps of a ring are 30 degrees apart)
    maxR *= 1.0353;
    // for each outline: the ring index of the nearest hits, the sum of their directions, the direction of the first one,
    // and the item of the first hit
    float kSel = 0.0, kHov = 0.0, idSel = 0.0;
    vec2 sumSel = vec2(0.0), sumHov = vec2(0.0), firstSel = vec2(0.0), firstHov = vec2(0.0);
    // a pixel next to this one (the first ring) is outside the selected item / the hover: the inner edge of the outline
    float edgeSel = 0.0, edgeHov = 0.0;
    // the item and the hover of the 4 pixels next to this one (right, up, left, down: the first ring at 0, 90, 180, 270 deg)
    vec4 nbSel = vec4(0.0), nbHov = vec4(0.0);
#endif
    float dSel = selNoHit, dHov = selNoHit, dPart = selNoHit;
    // the uv and the mask depth of the nearest sample: the x-ray test (a depth read) is done once after the search,
    // not inside the unrolled loop
    vec3 nSel = vec3(0.0), nHov = vec3(0.0);
    for (int ri = 0; ri < 4; ri++) {
        float r = 0.75 + float(ri) * (maxR - 0.75) / 3.0;
        for (int i = 0; i < 12; i++) {
            float a = (float(i) + 0.5 * float(ri)) * 0.5235988;
            vec2 o = vec2(cos(a), sin(a)) * r;
            vec2 uv = vUv + o * px;
            vec4 s = texture2D(tSelectionMask, uv);
            float sSel = floor(s.r + 0.5);
            float sPart = floor(s.g + 0.5);
            float sHov = step(0.5, s.b);
#if SEL_OUTLINE_AA
            vec2 dir = o / r;
            if (sSel > 0.5 && sSel != cSel && (cSel < 0.5 || sSel > cSel)) {
                if (r < dSel) {
                    kSel = float(ri);
                    idSel = sSel;
                    sumSel = vec2(0.0);
                    firstSel = dir;
                }
                if (r <= dSel) sumSel += dir;
            }
            if (sHov > 0.5 && cHov < 0.5) {
                if (r < dHov) {
                    kHov = float(ri);
                    sumHov = vec2(0.0);
                    firstHov = dir;
                }
                if (r <= dHov) sumHov += dir;
            }
            if (ri == 0) {
                if (cSel > 0.5 && sSel != cSel && (sSel < 0.5 || cSel > sSel)) edgeSel = 1.0;
                if (cHov > 0.5 && sHov < 0.5) edgeHov = 1.0;
                if (i == 0) { nbSel.x = sSel; nbHov.x = sHov; }
                if (i == 3) { nbSel.y = sSel; nbHov.y = sHov; }
                if (i == 6) { nbSel.z = sSel; nbHov.z = sHov; }
                if (i == 9) { nbSel.w = sSel; nbHov.w = sHov; }
            }
#endif
            // outer outline of each selected item (one-sided where two items touch)
            if (sSel > 0.5 && sSel != cSel && (cSel < 0.5 || sSel > cSel) && r < dSel) {
                dSel = r;
                nSel = vec3(uv, s.a);
            }
            if (sHov > 0.5 && cHov < 0.5 && r < dHov) {
                dHov = r;
                nHov = vec3(uv, selHoverDepth(s.b));
            }
            // segmentation lines between parts of the same item
            if (ri == 0 && sSel == cSel && cSel > 0.5 && sPart != cPart && sPart > cPart) dPart = min(dPart, r);
        }
    }

#if SEL_OUTLINE_AA
    // the distance to the mask edge, not the ring radius: between the ring before the hits (no hit) and the ring of the hits
    float ringStep = (maxR - 0.75) / 3.0;
    if (dSel < selNoHit) dSel = selEdgeDistance(sumSel, firstSel, kSel > 0.5 ? dSel - ringStep : 0.0, dSel, selWidth, cSel, cHov, false, px, nSel);
    if (dHov < selNoHit) dHov = selEdgeDistance(sumHov, firstHov, kHov > 0.5 ? dHov - ringStep : 0.0, dHov, selHoverWidth, cSel, cHov, true, px, nHov);
    // the inner edge, at a pixel next to the edge of an item (its own, else the item of the nearest hit) or of the hover
    float eSel = edgeSel > 0.5 ? cSel : kSel < 0.5 && dSel < selNoHit ? idSel : 0.0;
    float inSel = 1.0, inHov = 1.0;
    if (eSel > 0.5 || edgeHov > 0.5 || kHov < 0.5 && dHov < selNoHit) {
        vec4 d0 = texture2D(tSelectionMask, vUv + vec2(1.0, 1.0) * px);
        vec4 d1 = texture2D(tSelectionMask, vUv + vec2(-1.0, 1.0) * px);
        vec4 d2 = texture2D(tSelectionMask, vUv + vec2(-1.0, -1.0) * px);
        vec4 d3 = texture2D(tSelectionMask, vUv + vec2(1.0, -1.0) * px);
        vec4 dSels = floor(vec4(d0.r, d1.r, d2.r, d3.r) + 0.5);
        vec4 dHovs = step(0.5, vec4(d0.b, d1.b, d2.b, d3.b));
        // the part of the 3x3 pixels in the item / the hover. At a straight edge it is (1.5 - s) / 3, with s the distance
        // of the pixel center to the edge (outward, along the nearer axis); along a stair of the mask it changes from one
        // pixel to the next, as the distance to the real edge does
        vec4 one = vec4(1.0);
        float fSel = (step(abs(cSel - eSel), 0.5) + dot(one, step(abs(nbSel - eSel), vec4(0.5))) + dot(one, step(abs(dSels - eSel), vec4(0.5)))) / 9.0;
        float fHov = (cHov + dot(one, nbHov) + dot(one, dHovs)) / 9.0;
        // the outline from half a pixel inside the edge (less for a thinner outline) to the width: the alpha of the pixel is
        // the part of it in that band
        if (eSel > 0.5) inSel = selBand(1.5 - 3.0 * fSel, selWidth);
        inHov = selBand(1.5 - 3.0 * fHov, selHoverWidth);
    }
#endif
    if (selParts > 0.0 && dPart < selNoHit) {
        float hid = selHidden(vUv, c.a);
        float a = selParts * (hid > 0.5 ? 0.5 * selXray * dash : 1.0);
        col = selOver(col, selColor, a);
    }
    if (dHov < selNoHit) {
        float a = clamp(selHoverWidth + 0.5 - dHov, 0.0, 1.0);
#if SEL_OUTLINE_AA
        a = min(a, inHov);
#endif
        if (selHidden(nHov.xy, nHov.z) > 0.5) a *= selXray * dash * 0.8;
        col = selOver(col, selHoverColor, a);
    }
#if SEL_OUTLINE_AA
    // a hovered pixel has no hover hits: the inner edge alone
    else if (edgeHov > 0.5) {
        float a = inHov;
        if (selHidden(vUv, selHoverDepth(c.b)) > 0.5) a *= selXray * dash * 0.8;
        col = selOver(col, selHoverColor, a);
    }
    // the inner edge of the own item of the pixel
    float inOwn = 0.0;
    if (edgeSel > 0.5) {
        inOwn = inSel;
        if (selHidden(vUv, c.a) > 0.5) inOwn *= selXray * dash;
    }
#endif
    if (dSel < selNoHit) {
        float a = clamp(selWidth + 0.5 - dSel, 0.0, 1.0);
#if SEL_OUTLINE_AA
        // the edge of the item of the nearest hit: next to it, and not the own item of this pixel
        if (edgeSel < 0.5) a = min(a, inSel);
#endif
        if (selHidden(nSel.xy, nSel.z) > 0.5) a *= selXray * dash;
#if SEL_OUTLINE_AA
        a = max(a, inOwn);
#endif
        col = selOver(col, selColor, a);
    }
#if SEL_OUTLINE_AA
    else if (inOwn > 0.0) col = selOver(col, selColor, inOwn);
#endif
    return col;
}
`
