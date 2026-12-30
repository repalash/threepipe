import {
    BaseGroundPlugin,
    BasicShadowMap,
    bindToValue,
    Event,
    generateUiConfig,
    IGeometry,
    IMaterial,
    IScene,
    ISceneEventMap,
    LinearFilter,
    LinearMipmapLinearFilter,
    MaterialExtension,
    Mesh2,
    NoColorSpace,
    onChange,
    PCFShadowMap,
    PCFSoftShadowMap,
    PlaneGeometry,
    RGBAFormat,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    UiObjectConfig,
    uiSlider,
    uiToggle,
    UnsignedByteType,
    Vector2,
    VSMShadowMap,
    WebGLRenderTarget,
} from 'threepipe'
import {SSReflectionPlugin} from '../postprocessing/SSReflectionPlugin'
import {Reflector2} from '../../utils/Reflector2'
import {ShadowMapBaker} from '../../utils/ShadowMapBaker'

export class AdvancedGroundPlugin extends BaseGroundPlugin {
    public static readonly PluginType: string = 'AdvancedGroundPlugin'

    get shadowBaker(): ShadowMapBaker | undefined {
        return this._shadowBaker
    }

    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiToggle('Baked Shadows') @serialize() bakedShadows = true
    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiToggle('Planar Reflections') @serialize() groundReflection = false
    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiToggle('Physical Reflections') @serialize() physicalReflections = false
    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiToggle('Auto Shadow Frustum Size') @serialize() autoFrustumSize = true

    /**
     * The material extension of {@link edgeFade}, registered on the ground material with the plugin's other extensions.
     */
    private readonly _edgeFadeRange = new Vector2(0.5, 1)
    readonly edgeFadeExtension: MaterialExtension = {
        extraUniforms: {
            groundEdgeFade: {value: this._edgeFadeRange},
        },
        parsFragmentSnippet: () => this.edgeFade ? 'uniform vec2 groundEdgeFade;' : '',
        shaderExtender: (shader) => {
            if (!this.edgeFade) return
            // for this compile only, as ShadowMapBaker: the planar reflection's extension also sets USE_UV on the material
            ;(shader as any).defines.USE_UV = ''
            // After the shadow catcher's alpha (ShadowMapBaker), multiplied: the two combine in any order.
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <opaque_fragment>', `#include <opaque_fragment>
                #if !defined(OPAQUE) && defined(USE_UV)
                    gl_FragColor.a *= 1.0 - smoothstep(groundEdgeFade.x, groundEdgeFade.y, 2.0 * length(vUv - 0.5));
                #endif
            `)
        },
        computeCacheKey: () => this.edgeFade ? 'edgeFade' : '',
        isCompatible: material => (material as IMaterial & {isPhysicalMaterial?: boolean}).isPhysicalMaterial === true,
    }

    /**
     * Bends the planar reflection with the ground's normal or bump map, like water ({@link Reflector2.distortion}).
     * 0 (default) keeps a mirror image. Animate the material's `normalScale` for ripples.
     */
    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiSlider('Reflection Distortion', [0, 4], 0.01) @serialize() reflectionDistortion = 0

    /**
     * Reflects the environment map where the planar reflection has no object ({@link Reflector2.environment}), so a dark
     * object on a light glossy ground has a dark reflection. For {@link physicalReflections}. Off (default), the
     * reflections only add light to the ground.
     */
    @onChange(AdvancedGroundPlugin.prototype._refresh3)
    @uiToggle('Reflect Environment') @serialize() reflectionEnvironment = false

    /**
     * Fades a transparent ground out towards its edges, from {@link edgeFadeStart} to {@link edgeFadeEnd}, with or without
     * baked shadows. For a ground that keeps its reflections everywhere, turn off the baker's
     * {@link ShadowMapBaker.shadowCatcher} and {@link ShadowMapBaker.alphaVignette} too.
     */
    @onChange(AdvancedGroundPlugin.prototype._edgeFadeChanged)
    @uiToggle('Edge Fade') @serialize() edgeFade = false
    /** Where the fade starts: the distance from the centre as a fraction of half the ground's size (1: the middle of an edge, 1.41: a corner) */
    @onChange(AdvancedGroundPlugin.prototype._edgeFadeChanged)
    @uiSlider('Edge Fade Start', [0, 1.5], 0.01) @serialize() edgeFadeStart = 0.5
    /** Where the ground is fully transparent, in the same units as {@link edgeFadeStart} */
    @onChange(AdvancedGroundPlugin.prototype._edgeFadeChanged)
    @uiSlider('Edge Fade End', [0, 1.5], 0.01) @serialize() edgeFadeEnd = 1

    private _edgeFadeChanged() {
        this._edgeFadeRange.set(this.edgeFadeStart, this.edgeFadeEnd)
        this.edgeFadeExtension.setDirty?.() // the define and the cache key follow edgeFade
        this._viewer?.setDirty(this)
    }


    // because of inheritance breaks onChange
    private _refresh3(): void {
        this.refresh()
    }

    @serialize('shadowBaker')
    private _shadowBaker?: ShadowMapBaker
    // private _showDebug: boolean

    /**
     * autoBakeShadows - when true, shadows are baked automatically on scene update(whenever any object in the scene changes), set it to `false` to trigger baking manually with {@see bakeShadows()}
     */
    autoBakeShadows = true

    /**
     * bake shadows manually, to be used with {@see autoBakeShadows} set to false
     */
    bakeShadows() {
        this._shadowBaker?.reset()
    }

    constructor() {
        super()
        this._onSceneUpdate = this._onSceneUpdate.bind(this)
        const generatedUi = generateUiConfig(this)
        const matUI = generatedUi.find(f=>typeof f === 'function')!
        this.uiConfig = {
            label: 'Ground',
            type: 'folder',
            children: [
                ...generatedUi.filter(f => f !== matUI),
                ...this._extraUiConfig(),
                matUI,
            ],
        }
    }

    protected _createMesh(mesh?: Mesh2<IGeometry & PlaneGeometry, IMaterial>) {
        if (mesh) throw new Error('AdvancedGroundPlugin - mesh should not be provided')
        // created once on first use and reused: Reflector2 asks for the target on every reflection update
        const reflector = new Reflector2<IGeometry&PlaneGeometry>(this._geometry, ()=>this._reflectionTarget ??= this._viewer?.renderManager.createTarget({
            // type: HalfFloatType,
            type: UnsignedByteType,
            format: RGBAFormat,
            colorSpace: NoColorSpace, // todo: we can do rgbm if only opaque objects will be reflected
            size: {width: 1024, height: 1024},
            generateMipmaps: true,
            depthBuffer: true,
            minFilter: LinearMipmapLinearFilter,
            magFilter: LinearFilter,
            // isAntialiased: this._viewer.isAntialiased,
        })!, 0, this._createMaterial())
        const superOnBeforeRender = reflector.onBeforeRender

        // todo why is this required?
        reflector.onBeforeRender = (...params) => {
            let ssr = this._viewer?.getPluginByType<SSReflectionPlugin>('SSReflectionPlugin')
            if (ssr && ssr.isDisabled()) ssr = undefined
            if (ssr) ssr.disable(reflector.uuid, false) // todo: do we need to disable ssao also?

            // todo  ssbevel
            // let ssbevel = this._viewer?.getPluginByType<SSBevelPlugin>('SSBevelPlugin')?.pass?.passObject
            // if (ssbevel && !ssbevel.enabled) ssbevel = undefined
            // if (ssbevel) ssbevel.enabled = false

            superOnBeforeRender(...params)

            if (ssr) ssr.enable(reflector.uuid, false)
            // if (ssbevel) ssbevel.enabled = true // todo ssbevel
        }
        return reflector
    }

    declare _mesh: Reflector2<IGeometry&PlaneGeometry>
    private _reflectionTarget?: WebGLRenderTarget

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
    }

    protected _postFrame() {
        super._postFrame()
        if (!this._viewer) return
        if (!this.enabled) return
        if (this._shadowBaker && this.bakedShadows) {
            this._shadowBaker.autoUpdateShadow()
        }

    }
    protected _preRender() {
        super._preRender()
        if (!this._viewer) return
        this._mesh.reflectionTargetNeedsUpdate = this._viewer.renderManager.frameCount < 1
    }

    onRemove(viewer: ThreeViewer) {
        if (this._reflectionTarget) {
            viewer.renderManager.disposeTarget(this._reflectionTarget)
            this._reflectionTarget = undefined
        }
        super.onRemove(viewer) // unregisters the baker's material extension (_removeMaterial)
        this._shadowBaker?.dispose()
        this._shadowBaker = undefined
    }

    protected _removeMaterial() {
        if (!this._material) return
        if (this._shadowBaker && (this._material as any).groundMatExtension) {
            this._material.unregisterMaterialExtensions?.([this._shadowBaker.materialExtension])
            delete (this._material as any).groundMatExtension
        }
        if ((this._material as any).reflectorMatExtension) {
            const ext = this._mesh.materialExtension
            if (!ext) this._viewer?.console.warn('AdavancedGroundPlugin: unable to find the extension to unregister')
            this._material.unregisterMaterialExtensions?.([ext])
            delete (this._material as any).reflectorMatExtension
        }
        if ((this._material as any).edgeFadeMatExtension) {
            this._material.unregisterMaterialExtensions?.([this.edgeFadeExtension])
            delete (this._material as any).edgeFadeMatExtension
        }
        // todo: remove map or render target thats assigned

        super._removeMaterial()
    }

    protected _onSceneUpdate(event: ISceneEventMap['addSceneObject' | 'sceneUpdate'] & Event<'addSceneObject' | 'sceneUpdate', IScene>) {
        super._onSceneUpdate(event)
        // Skip widget/widgetRoot changes (e.g. selection widgets being added/removed)
        if (event?.object?.assetType === 'widget' || event?.object?.userData?.isWidgetRoot) return
        if (event.geometryChanged === false) return
        this.autoResetShadows()
    }

    autoResetShadows = () => {
        if (this.autoBakeShadows) this._shadowBaker?.reset()
    }

    public refresh(): void {
        if (!this._viewer) return
        if (!this.isDisabled()) {
            if (this.bakedShadows && !this._shadowBaker) {
                this._shadowBaker = new ShadowMapBaker(this._viewer)
                this._shadowBaker.attachedMesh = this._mesh
            } else if (!this.bakedShadows && this._shadowBaker) {
                this._shadowBaker.reset()
                this._shadowBaker.cleanupMaterial()
            }
            const ref = this._mesh
            if (ref.isReflector2) {
                ref.enabled = this.groundReflection
                ref.reflectorModePhysical = this.physicalReflections
                ref.distortion = this.reflectionDistortion
                ref.environment = this.reflectionEnvironment && this.physicalReflections
            }
        }
        super.refresh()
        // this._viewer.setDirty(this)
    }

    protected _refreshTransform() {
        if (!super._refreshTransform()) return false
        if (this.autoFrustumSize) {
            const baker = this.shadowBaker
            if (baker) {
                const fs = this.size / 2
                if (fs !== baker.light.shadowParams.frustumSize) {
                    baker.light.shadowParams.frustumSize = fs
                    baker.light.updateShadowParams()
                    baker.reset()
                }
                // ground.bakeShadows()
            }
        }
        return true
    }

    // see BaseGroundPlugin
    fromJSON(data: any, meta?: any): this | null {
        if (!super.fromJSON(data, meta)) return null
        if (data.autoFrustumSize === undefined) this.autoFrustumSize = false // for files which were saved before this option was added.
        return this
    }

    protected _refreshMaterial() {
        if (!this._viewer) return false
        super._refreshMaterial()
        if (!this._material) return

        if (this.groundReflection && this._mesh.isReflector2 && !(this._material as any).reflectorMatExtension) {
            const ext = this._mesh.materialExtension
            ext.updaters = [this._viewer.scene, this._viewer.renderManager]
            this._material.registerMaterialExtensions?.([ext])
            ;(this._material as any).reflectorMatExtension = true
        }
        if (!(this._material as any).edgeFadeMatExtension) {
            this._material.registerMaterialExtensions?.([this.edgeFadeExtension])
            ;(this._material as any).edgeFadeMatExtension = true
        }
        if (this.bakedShadows && this._shadowBaker && !(this._material as any).groundMatExtension) {
            this._material.registerMaterialExtensions?.([this._shadowBaker.materialExtension])
            ;(this._material as any).groundMatExtension = true
        }

        this._material.userData.ssreflDisabled = this.groundReflection
        this._material.userData.ssreflNonPhysical = !this.physicalReflections
        this._material.userData.ssaoDisabled = true
        this._material.userData.sscsDisabled = true
        this._viewer.setDirty(this)
    }

    uiConfig: UiObjectConfig
    protected _extraUiConfig(): (UiObjectConfig | (() => UiObjectConfig|UiObjectConfig[]))[] {
        return [
            {
                label: 'Shadow Frames',
                type: 'input',
                hidden: ()=> !this._shadowBaker,
                stepSize: 1,
                bounds: [1, 1000],
                property: ()=>[this._shadowBaker, 'maxFrameNumber'],
            },
            {
                label: 'Alpha Vignette',
                type: 'checkbox',
                hidden: ()=> !this._material || (this._material.transmission || 0) < 0.0001 && !this._material.transparent,
                property: ()=>[this._shadowBaker, 'alphaVignette'],
                limitedUi: true,
                onChange: ()=>this.uiConfig?.uiRefresh?.(true, 'postFrame'),
            },
            {
                label: 'Shadow Catcher',
                type: 'checkbox',
                // alphaMap mode: the shadow is the alpha, always a catcher
                hidden: ()=> !this._shadowBaker || this._shadowBaker.groundMapMode === 'alphaMap' || !this._material || (this._material.transmission || 0) < 0.0001 && !this._material.transparent,
                property: ()=>[this._shadowBaker, 'shadowCatcher'],
                limitedUi: true,
            },
            {
                label: 'Alpha Vignette Axis',
                type: 'dropdown',
                hidden: ()=> !this._shadowBaker?.alphaVignette || !this._material || (this._material.transmission || 0) < 0.0001 && !this._material.transparent,
                property: ()=>[this._shadowBaker, 'alphaVignetteAxis'],
                children: ['x', 'y', 'xy'].map(v => ({label: v, value: v})),
                limitedUi: true,
            },
            {
                label: 'Shadow type',
                type: 'dropdown',
                hidden: ()=> !this._shadowBaker,
                property: ()=>[this._shadowBaker, 'groundMapMode'],
                children: [
                    {label: 'aoMap'},
                    {label: 'map'},
                    {label: 'alphaMap'},
                ],
                limitedUi: true,
            },
            {
                label: 'Smooth Shadow',
                type: 'checkbox',
                property: ()=>[this._shadowBaker, 'smoothShadow'],
            },
            {
                label: 'Baked shadow type',
                type: 'dropdown',
                children: [['Basic', BasicShadowMap], ['PCF', PCFShadowMap], ['PCFSoft', PCFSoftShadowMap], ['VSM', VSMShadowMap]].map((v) => ({label: v[0].toString(), value: v[1]})),
                property: ()=>[this._shadowBaker, 'shadowMapType'],
            },
            {
                type: 'folder',
                label: 'Randomized Light',
                hidden: ()=> !this._shadowBaker,
                limitedUi: true,
                children: [
                    {
                        type: 'color',
                        label: 'Color',
                        property: ()=>[this._shadowBaker?.light, 'color'],
                    },
                    // {
                    //     type: 'slider',
                    //     label: 'Intensity',
                    //     bounds: [0, 100],
                    //     property: ()=>[this._shadowBaker?.light, 'intensity'],
                    // },
                    // {
                    //     type: 'checkbox',
                    //     label: 'Shadow Enabled',
                    //     property: ()=>[this._shadowBaker?.light?.shadowParams, 'enabled'],
                    //     onChange: [this._shadowBaker?.light?.updateShadowParams, this.autoResetShadows],
                    // },
                    {
                        type: 'slider',
                        bounds: [0.0, 1],
                        property: ()=>[this._shadowBaker?.light?.randomParams, 'focus'],
                        onChange: this.autoResetShadows,
                    },
                    {
                        type: 'slider',
                        bounds: [0.0, 1],
                        property: ()=>[this._shadowBaker?.light?.randomParams, 'spread'],
                        onChange: this.autoResetShadows,
                        limitedUi: true,
                    },
                    {
                        type: 'slider',
                        bounds: [0.01, 60],
                        property: ()=>[this._shadowBaker?.light?.randomParams, 'distanceScale'],
                        onChange: [this._shadowBaker?.light?.updateShadowParams, this.autoResetShadows],
                    },
                    {
                        type: 'vec3',
                        bounds: [-1, 1],
                        property: ()=>[this._shadowBaker?.light?.randomParams, 'direction'],
                        onChange: this.autoResetShadows,
                        limitedUi: true,
                    },
                    {
                        type: 'vec3',
                        bounds: [-1, 1],
                        property: ()=>[this._shadowBaker?.light?.randomParams, 'normalDirection'],
                        onChange: this.autoResetShadows,
                        limitedUi: true,
                    },
                    {
                        type: 'slider',
                        bounds: [0.01, 10],
                        property: ()=>[this._shadowBaker?.light?.shadowParams, 'radius'],
                        onChange: [this._shadowBaker?.light?.updateShadowParams, this.autoResetShadows],
                    },
                    {
                        type: 'input',
                        property: ()=>[this._shadowBaker?.light?.shadowParams, 'frustumSize'],
                        hidden: ()=> this.autoFrustumSize,
                        onChange: [this._shadowBaker?.light?.updateShadowParams, this.autoResetShadows],
                    },
                    {
                        type: 'slider',
                        bounds: [-0.1, 0.1],
                        property: ()=>[this._shadowBaker?.light?.shadowParams, 'bias'],
                        onChange: [this._shadowBaker?.light?.updateShadowParams, this.autoResetShadows],
                    },
                ],
            },
        ]
    }

    @bindToValue({key: 'groundReflection'})
        planarReflections: boolean
}

/**
 * @deprecated - use {@link AdvancedGroundPlugin} instead
 */
export const GroundPlugin = AdvancedGroundPlugin
