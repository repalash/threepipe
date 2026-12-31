import {
    AViewerPluginSync,
    type MaterialExtension,
    onChange,
    type PhysicalMaterial,
    RenderManager,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiFolderContainer,
    uiSlider,
    uiToggle,
} from 'threepipe'

/** Width of the bright middle of a lamp, as a share of the lamp */
const MIDDLE = 0.55

const pars = `
uniform float softboxHotspot;
// Highlight of a rect area light that is brighter in the middle: by the place on the lamp that is mirrored here
vec3 softboxEvaluate(const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[4]) {
    vec3 x = 0.5 * (rectCoords[1] - rectCoords[0]), y = 0.5 * (rectCoords[3] - rectCoords[0]), n = cross(x, y);
    vec3 toCenter = 0.5 * (rectCoords[0] + rectCoords[2]) - P, R = reflect(-V, N);
    float t = dot(toCenter, n) / min(dot(R, n), -1e-5 * length(n)); // n points out of the lamp. A ray that goes away from it lands far off
    vec3 q = t * R - toCenter;
    // how far the lobe spreads at the lamp, in half sizes of the lamp: 1 / mInv[0][0] is its width
    vec2 size2 = vec2(dot(x, x), dot(y, y)), blur = clamp(t / (max(mInv[0][0], 1.) * sqrt(size2)), 0.15, 4.);
    vec2 in2 = 1. - smoothstep(${MIDDLE} - blur, ${MIDDLE} + blur, abs(vec2(dot(q, x), dot(q, y))) / size2);
    float middle = in2.x * in2.y;
    return (1. - softboxHotspot + softboxHotspot * middle) / (1. - softboxHotspot * ${(1 - MIDDLE * MIDDLE).toFixed(4)}) // as much light as before
        * LTC_Evaluate(N, V, P, mInv, rectCoords);
}
`

/**
 * Softbox Plugin
 *
 * Rect area lights that are brighter in the middle, like real softboxes: three.js has them equally bright all over. Their
 * reflections get a bright core that fades to the edge, in place of a flat patch with a hard border. The light on the
 * scene stays as strong. It works for the highlights of all physical materials, and costs little.
 * @category Plugins
 */
@uiFolderContainer('Softbox')
export class SoftboxPlugin extends AViewerPluginSync {
    static readonly PluginType = 'SoftboxPlugin'

    @uiToggle('Enabled')
    @onChange(SoftboxPlugin.prototype.setDirty)
    @serialize() enabled = true

    /** How much of the light of a lamp is only in its middle. 0: equally bright, 0.35: a softbox with a diffuser, 1: only the middle */
    @uiSlider('Hotspot', [0, 1], 0.01)
    @onChange(SoftboxPlugin.prototype.setDirty)
    @serialize() hotspot = 0.35

    private _uniforms = {softboxHotspot: {value: 0.35}}

    readonly materialExtension: MaterialExtension = {
        uuid: SoftboxPlugin.PluginType,
        priority: -20, // after the extensions that bring highlights of their own
        extraUniforms: {...this._uniforms},
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: () => this.isDisabled() ? '0' : 'softbox',
        shaderExtender: (shader) => {
            if (this.isDisabled()) return
            let f = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', RenderManager.ShaderChunk.lights_physical_pars_fragment)
            // hair and others can have no highlights of this kind
            if (!f.includes('vec3 LTC_Evaluate(')) return
            // those with a lobe (mInv, mInvClearcoat …): the diffuse light has the identity in that place
            f = f.replace(/LTC_Evaluate\(([^()]*\bmInv\w*[^()]*)\)(?!\s*\{)/g, (all, args: string) => args.includes('const in') ? all : `softboxEvaluate(${args})`)
            shader.fragmentShader = shaderReplaceString(f, 'vec3 LTC_EdgeVectorFormFactor(', 'vec3 softboxEvaluate(const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[4]);\n', {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', pars, {prepend: true})
        },
        onObjectRender: () => {
            this._uniforms.softboxHotspot.value = Math.min(1, Math.max(0, this.hotspot))
        },
    }

    setDirty(): void {
        this.materialExtension?.setDirty?.()
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        super.onRemove(viewer)
    }
}
