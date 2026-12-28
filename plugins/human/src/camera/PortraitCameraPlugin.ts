import {
    AScreenPassExtensionPlugin,
    type ICamera,
    Matrix4,
    onChange,
    ProgressivePlugin,
    serialize,
    SSAAPlugin,
    ThreeViewer,
    uiFolderContainer,
    uiNumber,
    uiSlider,
    uiToggle,
    Vector4,
} from 'threepipe'
import pars from './portraitCamera.pars.glsl'
import patch from './portraitCamera.glsl'

/**
 * Portrait Camera Plugin
 *
 * The picture of a camera, for portraits: exposure, a contrast curve that keeps the colour of skin, sharpening and grain.
 * With an {@link aperture} it has the depth of field of a real lens: each frame that ProgressivePlugin averages looks
 * through another point of the lens, so blur, edges and things behind others are right, also for hair. It needs a still
 * picture: while something moves, all is sharp.
 *
 * Use it in place of the TonemapPlugin (`tonemap: false` in the viewer options).
 * @category Plugins
 */
@uiFolderContainer('Portrait Camera')
export class PortraitCameraPlugin extends AScreenPassExtensionPlugin {
    static readonly PluginType = 'PortraitCameraPlugin'

    @uiToggle('Enabled') @onChange(PortraitCameraPlugin.prototype.setDirty)
    @serialize() enabled = true
    @uiSlider('Exposure', [0, 6]) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() exposure = 1
    @uiSlider('Contrast', [0.8, 2]) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() contrast = 1.35
    @uiSlider('Saturation', [0, 2]) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() saturation = 1.1
    /** How far the darkest tones go down */
    @uiSlider('Toe', [0, 0.05], 0.001) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() toe = 0.006
    @uiSlider('Sharpness', [0, 2]) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() sharpness = 0.6
    @uiSlider('Grain', [0, 0.1], 0.001) @onChange(PortraitCameraPlugin.prototype._changed)
    @serialize() grain = 0.012

    /** Radius of the opening of the lens, in the unit of the scene: focal length / f-number / 2. 0: all is sharp */
    @uiNumber('Aperture') @onChange(PortraitCameraPlugin.prototype._changedLens)
    @serialize() aperture = 0
    /** Distance that is sharp, along the view. 0: the target of the camera */
    @uiNumber('Focus distance') @onChange(PortraitCameraPlugin.prototype._changedLens)
    @serialize() focus = 0

    dependencies = [ProgressivePlugin]
    private _lens: {camera: ICamera, projection: Matrix4, inverse: Matrix4} | null = null

    private _tone = {value: new Vector4()}
    private _detail = {value: new Vector4()}
    private _seed = {value: 1}
    extraUniforms = {pcTone: this._tone, pcDetail: this._detail, pcSeed: this._seed}
    parsFragmentSnippet = () => this.isDisabled() ? '' : pars
    priority = -50

    constructor(exposure = 1) {
        super(patch)
        this.exposure = exposure
        this._changed()
    }

    protected _changed() {
        this._tone?.value.set(this.exposure, this.contrast, this.saturation, this.toe)
        this._detail?.value.set(this.sharpness, 0.9, this.grain, 0.5)
        this._viewer?.renderManager.screenPass.setDirty()
    }

    protected _changedLens() {
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // after the jitter of SSAAPlugin, which computes the projection again
        const listen = () => {
            this._unlisten(viewer)
            viewer.addEventListener('preRender', this._openLens)
            viewer.addEventListener('postRender', this._closeLens)
        }
        listen()
        viewer.forPlugin(SSAAPlugin, listen, undefined, this)
    }

    onRemove(viewer: ThreeViewer) {
        this._unlisten(viewer)
        this._closeLens()
        super.onRemove(viewer)
    }

    private _unlisten(viewer: ThreeViewer) {
        viewer.removeEventListener('preRender', this._openLens)
        viewer.removeEventListener('postRender', this._closeLens)
    }

    private _openLens = () => {
        const viewer = this._viewer, frame = viewer?.renderManager.frameCount ?? 0
        if (!viewer || this.isDisabled() || !(this.aperture > 0) || frame < 1 || this._lens) return
        const camera = viewer.scene.mainCamera
        if (!(camera as any).isPerspectiveCamera) return
        const focus = this.focus || camera.position.distanceTo(camera.target)
        this._lens = {camera, projection: camera.projectionMatrix.clone(), inverse: camera.projectionMatrixInverse.clone()}
        shiftLens(camera.projectionMatrix, ...lensPoint(frame), this.aperture, focus)
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }

    private _closeLens = () => {
        if (!this._lens) return
        const {camera, projection, inverse} = this._lens
        camera.projectionMatrix.copy(projection)
        camera.projectionMatrixInverse.copy(inverse)
        this._lens = null
    }

    fromJSON(data: any, meta?: any) {
        const r = super.fromJSON(data, meta)
        this._changed()
        return r
    }
}

/** Points spread evenly over a disc of radius 1, for any number of frames: the R2 sequence (Roberts 2018) on Shirley's disc */
export function lensPoint(i: number): [number, number] {
    const g = 1.324717957244746
    const r = Math.sqrt((0.5 + i / g) % 1), a = 2 * Math.PI * ((0.5 + i / (g * g)) % 1)
    return [r * Math.cos(a), r * Math.sin(a)]
}

/**
 * Looks through the point `x`, `y` (-1 to 1) of a lens: moves the eye there and shears the view, so that what is at the
 * distance `focus` stays where it is.
 */
export function shiftLens(projection: Matrix4, x: number, y: number, aperture: number, focus: number) {
    const e = projection.elements, dx = x * aperture, dy = y * aperture
    e[8] -= e[0] * dx / focus
    e[9] -= e[5] * dy / focus
    e[12] -= e[0] * dx
    e[13] -= e[5] * dy
    return projection
}
