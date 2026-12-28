import {AScreenPassExtensionPlugin, onChange, serialize, uiFolderContainer, uiSlider, uiToggle, Vector4} from 'threepipe'
import pars from './portraitCamera.pars.glsl'
import patch from './portraitCamera.glsl'

/**
 * Portrait Camera Plugin
 *
 * The picture of a camera, for portraits: exposure, a contrast curve that keeps the colour of skin, sharpening and grain.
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

    fromJSON(data: any, meta?: any) {
        const r = super.fromJSON(data, meta)
        this._changed()
        return r
    }
}
