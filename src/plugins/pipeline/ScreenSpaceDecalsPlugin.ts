import {Matrix4, Vector2, Vector3, Vector4, WebGLRenderTarget} from 'three'
import {uiFolderContainer} from 'uiconfig.js'
import {glsl} from 'ts-browser-helpers'
import {ExtendedShaderPass, IPassID, IPipelinePass} from '../../postprocessing'
import {ICamera, IRenderManager, IScene, IWebGLRenderer} from '../../core'
import {ThreeViewer} from '../../viewer'
import {MaterialExtension} from '../../materials'
import {shaderUtils} from '../../utils'
import {PipelinePassPlugin} from '../base/PipelinePassPlugin'
import {GBufferPlugin} from './GBufferPlugin'
import {MAX_PROJECTED_DECALS, packProjectedDecal, ProjectedDecalSettings, ProjectedDecalsPlugin} from '../material/ProjectedDecalsPlugin'

/**
 * The fullscreen pass of {@link ScreenSpaceDecalsPlugin}: the world position and normal of each pixel from the G-buffer,
 * then the projectors in screen mode, blended over the lit image (before the tone mapping).
 */
export class ScreenSpaceDecalsPass extends ExtendedShaderPass implements IPipelinePass {
    readonly after: IPassID[] = ['render']
    readonly before: IPassID[] = ['progressive', 'screen']
    readonly required: IPassID[] = ['render']

    constructor(public readonly passId: IPassID) {
        super({
            defines: {
                ['LINEAR_DEPTH']: 1,
                ['PERSPECTIVE_CAMERA']: 1, // set from the camera
                ['MAX_DECALS']: MAX_PROJECTED_DECALS,
            },
            uniforms: {
                tDiffuse: {value: null},
                projection: {value: new Matrix4()},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                cameraPositionWorld: {value: new Vector3()},
                cameraMatrixWorld: {value: new Matrix4()},
                decalRows: {value: Array.from({length: MAX_PROJECTED_DECALS * 3}, () => new Vector4())},
                decalUv: {value: Array.from({length: MAX_PROJECTED_DECALS}, () => new Vector4())},
                decalParams: {value: Array.from({length: MAX_PROJECTED_DECALS}, () => new Vector4())},
                decalCount: {value: 0},
                decalAtlas: {value: null},
            },
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: glsl`
#include <common>
#include <packing>
#define THREE_PACKING_INCLUDED
#include <cameraHelpers>
#include <gbuffer_unpack>

varying vec2 vUv;
// tDiffuse is declared by ExtendedShaderMaterial, with tDiffuseTexelToLinear
uniform mat4 cameraMatrixWorld;
uniform vec4 decalRows[MAX_DECALS * 3];
uniform vec4 decalUv[MAX_DECALS];
uniform vec4 decalParams[MAX_DECALS];
uniform int decalCount;
uniform sampler2D decalAtlas;

void main() {
    vec4 color = tDiffuseTexelToLinear(texture2D(tDiffuse, vUv));
    float depth;
    vec3 viewNormal;
    getDepthNormal(vUv, depth, viewNormal);
    if (depth < 0.999) { // not the background
        vec4 world = cameraMatrixWorld * vec4(screenToView3(vUv, depthToViewZ(depth)), 1.0);
        vec3 normal = normalize((cameraMatrixWorld * vec4(viewNormal, 0.0)).xyz);
        for (int i = 0; i < MAX_DECALS; i++) {
            if (i >= decalCount) break;
            vec4 r2 = decalRows[i * 3 + 2];
            vec3 p = vec3(dot(decalRows[i * 3], world), dot(decalRows[i * 3 + 1], world), dot(r2, world));
            if (any(greaterThan(abs(p), vec3(0.5)))) continue;
            vec4 params = decalParams[i];
            float facingStart = min(params.y, 0.999); // inside the cosines a surface can have (a narrow maxAngle still reaches 1)
            float facing = smoothstep(facingStart, min(facingStart + 0.15, 1.0), dot(normal, normalize(r2.xyz)));
            float depthFade = 1.0 - smoothstep(0.4, 0.5, abs(p.z));
            vec4 uvRect = decalUv[i];
            vec4 decal = texture2D(decalAtlas, uvRect.xy + (p.xy + 0.5) * uvRect.zw);
            float a = decal.a * params.x * facing * depthFade;
            // w: 0 paints over the lit color, 1 multiplies it (darkens, for dirt and stains)
            color.rgb = params.w < 0.5 ? mix(color.rgb, decal.rgb, a) : color.rgb * mix(vec3(1.0), decal.rgb, a);
        }
    }
    gl_FragColor = color;
    #include <colorspace_fragment>
}
`,
        }, 'tDiffuse')
        this.needsSwap = true
        this.clear = false
    }

    /** With no projector in screen mode it draws nothing and does not swap the buffers (no fullscreen copy for nothing) */
    render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget | null, readBuffer?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
        this.needsSwap = this.enabled && this.material.uniforms.decalCount.value > 0
        if (!this.needsSwap) return
        // the camera's matrix as the G-buffer and the scene were drawn with: the renders update it after beforeRender
        // (a camera moved by code without updateMatrixWorld)
        if (this._camera) this.material.uniforms.cameraMatrixWorld.value.copy(this._camera.matrixWorld)
        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
    }

    private _camera?: ICamera

    beforeRender(_: IScene, camera: ICamera, _1: IRenderManager) {
        if (!this.enabled) return
        this._camera = camera
        this.updateShaderProperties(camera) // projection, near and far, position (the render manager's frame count and size are not used)
    }
}

/**
 * Screen Space Decals Plugin
 *
 * Decals drawn over the lit image, from the depth and normals of the G-buffer: a fullscreen pass after the render and
 * before the tone mapping. It uses the projectors of {@link ProjectedDecalsPlugin} (and its atlas) whose settings have
 * `screen: true`; those are left out of the material extension. Unlike the projected decals in the materials, these
 * land on any opaque surface whatever its material (unlit, lines, custom shaders), but they are not lit: `blend`
 * `'multiply'` darkens the lit color (dirt, stains, soot look right), `'alpha'` paints over it (signs, glowing or
 * stylised marks). They are applied where the G-buffer has depth, so behind transparent objects they show through them.
 *
 * Needs {@link GBufferPlugin} (added as a dependency) and {@link ProjectedDecalsPlugin} for the projectors.
 *
 * @category Plugins
 */
@uiFolderContainer('Screen Space Decals')
export class ScreenSpaceDecalsPlugin extends PipelinePassPlugin<ScreenSpaceDecalsPass, 'screenSpaceDecals'> {
    readonly passId = 'screenSpaceDecals'
    public static readonly PluginType = 'ScreenSpaceDecalsPlugin'

    dependencies = [GBufferPlugin, ProjectedDecalsPlugin]
    toJSON: any = undefined

    private _gbufferUnpackExtension = undefined as MaterialExtension | undefined
    private _gbufferUnpackExtensionChanged = () => {
        if (!this._pass || !this._viewer) return
        const extension = this._viewer.renderManager.gbufferUnpackExtension
        if (this._gbufferUnpackExtension === extension) return
        if (this._gbufferUnpackExtension) this._pass.material.unregisterMaterialExtensions([this._gbufferUnpackExtension])
        this._gbufferUnpackExtension = extension
        if (extension) this._pass.material.registerMaterialExtensions([extension])
    }

    protected _createPass() {
        return new ScreenSpaceDecalsPass(this.passId)
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._gbufferUnpackExtensionChanged()
        viewer.renderManager.addEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.renderManager.removeEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
        if (this._gbufferUnpackExtension) this._pass?.material.unregisterMaterialExtensions([this._gbufferUnpackExtension])
        this._gbufferUnpackExtension = undefined
        super.onRemove(viewer)
    }

    /**
     * Packs the projectors in screen mode. The pass stays enabled when there are none (the render manager calls
     * beforeRender only on enabled passes): its render then does nothing.
     */
    protected _beforeRender(scene?: IScene, camera?: ICamera, renderManager?: IRenderManager): boolean {
        if (!super._beforeRender(scene, camera, renderManager) || !this._pass || !this._viewer) return false
        const projected = this._viewer.getPlugin(ProjectedDecalsPlugin)
        const uniforms = this._pass.material.uniforms
        const projectors = projected && !projected.isDisabled() && projected.atlas ?
            projected.projectors().filter(o => (o.userData.projectedDecal as ProjectedDecalSettings).screen) : []
        const count = Math.min(projectors.length, MAX_PROJECTED_DECALS)
        const flipY = projected?.atlas?.flipY ?? true
        for (let i = 0; i < count; i++) {
            const o = projectors[i]
            o.updateWorldMatrix(true, false)
            const settings = o.userData.projectedDecal as ProjectedDecalSettings
            const rect = projected!.layout.rects[settings.rect ?? 0] ?? {x: 0, y: 0, w: 1, h: 1}
            packProjectedDecal(o.matrixWorld, rect, flipY, settings, {
                rows: uniforms.decalRows.value.slice(i * 3, i * 3 + 3), uv: uniforms.decalUv.value[i], params: uniforms.decalParams.value[i],
            })
        }
        uniforms.decalCount.value = count
        uniforms.decalAtlas.value = projected?.atlas ?? null
        return true
    }
}
