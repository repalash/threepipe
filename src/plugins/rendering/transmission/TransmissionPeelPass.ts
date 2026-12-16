import {
    Box3,
    BufferGeometry,
    Camera,
    DoubleSide,
    FloatType,
    Frustum,
    Group,
    HalfFloatType,
    Material,
    Matrix4,
    NearestFilter,
    NoBlending,
    NoColorSpace,
    Object3D,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Sphere,
    Vector2,
    Vector4,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {glsl} from 'ts-browser-helpers'
import {RenderTargetManager} from '../../../rendering'
import {IWebGLRenderer} from '../../../core'
import {alphaCutFragment, alphaCutParsFragment, alphaCutUniforms, copyAlphaCut, copyFlatShading, copyLocalClipping, flatFaceNormal, renderTransmissiveObjects} from './TransmissionBackfacePass'
import {compileDisplacement, copyDisplacement, displacementReach, displacementUniforms} from './TransmissionDisplacement'
import {TransmissionMediaTable} from './TransmissionMediaTable'

/**
 * Depth peeling of the glass with the 'peeled' refraction model (TransmissionPlugin), for the multi-surface
 * refraction of the transmission shader (Everitt 2001, "Interactive Order-Independent Transparency").
 *
 * Renders, before the transmissive objects (ExtendedRenderPass), only those objects, {@link layers} times, front and back
 * faces (DoubleSide): layer 0 keeps the nearest surface of each pixel, layer k the nearest one behind layer k - 1 (a
 * fragment not behind it, by a small relative epsilon, is discarded). So a pixel gets the surfaces along its view ray
 * in depth order: the front and back of a glass wall, then those of the wall behind, the liquid inside, the glass
 * behind the glass. Per pixel and layer, RGBA float (FloatType, HalfFloat without EXT_color_buffer_float):
 * - rg: the outward normal in view space, octahedral (Cigolle et al. 2014, JCGT 3(2), listing 1);
 * - b: the view z (negative);
 * - a: the index of the material in {@link media} + 1 (0: no surface).
 * Each layer is rendered into a target of the render size with its own depth buffer (reading the previous layer), then
 * copied into its tile of {@link target}, an atlas of 2 columns and ceil(layers / 2) rows: the transmission shader
 * reads every layer through one sampler (a physical material with maps is near the 16 texture units already).
 *
 * The shader (transmissionRefraction.glsl, model 6) follows the refracted ray through these surfaces: from the gap
 * between two layers it marches to the next layer along the ray, bends there with the index of its material, and goes
 * on until it leaves all glass, as the 'traced' model does with a BVH.
 * Skipped (target not rendered) when no such object is in the view.
 */
export class TransmissionPeelPass {
    /**
     * Set by TransmissionPlugin, which calls {@link render} when true and a transmissive object is visible (before the transmission render of ExtendedRenderPass).
     */
    enabled = false

    /**
     * Number of layers peeled (2 to 8, even). Each layer is one render of the peeled objects.
     */
    layers = 6

    /**
     * Whether a material is drawn in this pass: set by TransmissionPlugin (transmissive, 'peeled' model).
     */
    isPeeledMaterial: (material: Material) => boolean = () => false

    /**
     * The peeled materials of the last {@link render}: their index (the alpha of the layers, minus 1), ior and
     * absorption.
     */
    readonly media = new TransmissionMediaTable()

    readonly material: TransmissionPeelMaterial

    /**
     * The atlas of the layers, after the first {@link render}.
     */
    get target(): WebGLRenderTarget | undefined {
        return this._atlas
    }

    /**
     * Columns and rows of tiles in {@link target}.
     */
    readonly grid = new Vector2(2, 2)

    /**
     * The world bounding sphere of the objects drawn in the last {@link render}: the shader ends its marches there.
     */
    readonly bounds = new Sphere()

    /**
     * Number of objects drawn in the last {@link render} (0 when it was skipped).
     */
    get objectCount(): number {
        return this._objects.length
    }

    /**
     * Whether `object` was drawn in the last {@link render}: its surfaces are in the layers.
     */
    peels(object: Object3D): boolean {
        return this._objectSet.has(object)
    }

    private _atlas?: WebGLRenderTarget
    private _layerTarget?: WebGLRenderTarget
    private readonly _objects: Object3D[] = []
    private readonly _objectSet = new Set<Object3D>()
    private readonly _frustum = new Frustum()
    private readonly _projScreen = new Matrix4()
    private readonly _box = new Box3()
    private readonly _objectBox = new Box3()
    private readonly _fsQuad = new FullScreenQuad()
    private readonly _copyMaterial = new ShaderMaterial({
        uniforms: {tSource: {value: null}},
        vertexShader: glsl`
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }
        `,
        fragmentShader: glsl`
            uniform sampler2D tSource;
            varying vec2 vUv;
            void main() {
                gl_FragColor = texelFetch(tSource, ivec2(gl_FragCoord.xy) % textureSize(tSource, 0), 0);
            }
        `,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
    })

    constructor(private readonly _targetManager: RenderTargetManager) {
        this.material = new TransmissionPeelMaterial(this)
    }

    /**
     * Peels the objects of `scene` whose material {@link isPeeledMaterial}, visible to `camera`, into the atlas, each
     * layer `width` x `height`. Returns false when there is none (the atlas is not rendered).
     * The renderer's render target, mip level, cube face, clear colour and alpha, autoClear, the scene's override
     * material, the objects' and the camera's layers are restored.
     */
    render(renderer: WebGLRenderer, scene: Scene, camera: Camera, width: number, height: number): boolean {
        this._objects.length = 0
        this._objectSet.clear()
        if (!width || !height || !this._isSupported(renderer)) return false
        camera.updateMatrixWorld()
        this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this._frustum.setFromProjectionMatrix(this._projScreen)
        this._collect(scene, camera)
        if (!this._objects.length) return false
        this.material.updateDisplacement(this._objects)

        const materials: Material[] = []
        this._box.makeEmpty()
        for (const o of this._objects) {
            const m = (o as any).material as Material | Material[]
            for (const mat of Array.isArray(m) ? m : [m]) if (this.drawsMaterial(mat)) materials.push(mat)
            // the object's own geometry (setFromObject would add its children)
            // (skinned, instanced and batched meshes have a box of their own, of the pose and of all instances)
            const mesh = o as any
            const own = (mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.isBatchedMesh) && typeof mesh.computeBoundingBox === 'function'
            if (own) mesh.computeBoundingBox()
            const geometry = mesh.geometry as BufferGeometry
            if (!own && !geometry.boundingBox) geometry.computeBoundingBox()
            const local = own ? mesh.boundingBox : geometry.boundingBox
            // grown by the reach of its displacement: the displaced surface is drawn
            if (local) this._box.union(this._objectBox.copy(local).expandByScalar(displacementReach(o)).applyMatrix4(o.matrixWorld))
        }
        this.media.update(materials)
        this._box.getBoundingSphere(this.bounds)

        const layers = Math.max(2, Math.min(8, Math.round(this.layers / 2) * 2))
        const atlas = this._getAtlas(renderer, width, height, layers)
        this.material.uniforms.peelHalfFloat.value = atlas.texture.type === HalfFloatType ? 1 : 0
        const layerTarget = this._layerTarget!
        const lastTarget = renderer.getRenderTarget()
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        const lastAutoClear = renderer.autoClear
        for (let k = 0; k < layers; k++) {
            this.material.setLayer(k, k > 0 ? atlas.texture : null, this._tile(k - 1, width, height))
            renderTransmissiveObjects(renderer, scene, camera, this._objects, layerTarget, this.material, 0)
            // into tile k of the atlas
            const tile = this._tile(k, width, height)
            atlas.viewport.copy(tile)
            renderer.setRenderTarget(atlas)
            renderer.autoClear = false
            this._copyMaterial.uniforms.tSource.value = layerTarget.texture
            this._fsQuad.material = this._copyMaterial
            ;(renderer as IWebGLRenderer).renderWithModes({
                sceneRender: true,
                opaqueRender: true,
                shadowMapRender: false,
                backgroundRender: false,
                transparentRender: true,
                transmissionRender: false,
            }, () => this._fsQuad.render(renderer))
            atlas.viewport.set(0, 0, atlas.width, atlas.height)
        }
        this._copyMaterial.uniforms.tSource.value = null
        this.material.setLayer(0, null, new Vector4())
        renderer.autoClear = lastAutoClear
        renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        return true
    }

    // the tile of layer k in the atlas (x, y, width, height in texels); column k % 2, row floor(k / 2)
    private _tile(k: number, width: number, height: number): Vector4 {
        if (k < 0) return new Vector4()
        return new Vector4(k % 2 * width, Math.floor(k / 2) * height, width, height)
    }

    // The visible meshes with a 'peeled' material, as three would render them (visibility, layers, frustum).
    private _collect(object: Object3D, camera: Camera) {
        if (!object.visible) return
        const o = object as any
        if ((o.isMesh || o.isSkinnedMesh) && object.layers.test(camera.layers) &&
            (!object.frustumCulled || this._frustum.intersectsObject(object))) {
            const material = o.material as Material | Material[] | undefined
            if (material && (Array.isArray(material) ? material.some(m => this.drawsMaterial(m)) : this.drawsMaterial(material))) {
                this._objects.push(object)
                this._objectSet.add(object)
            }
        }
        for (const child of object.children) this._collect(child, camera)
    }

    /**
     * @internal for the override material: whether `material` (one of an object's) is drawn here.
     */
    drawsMaterial(material: Material | undefined): boolean {
        return !!material && material.visible && (material as any).transmission > 0 && this.isPeeledMaterial(material)
    }

    private _isSupported(renderer: WebGLRenderer) {
        return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
    }

    private _getAtlas(renderer: WebGLRenderer, width: number, height: number, layers: number): WebGLRenderTarget {
        const rows = Math.ceil(layers / 2)
        this.grid.set(2, rows)
        // the view z needs float precision; HalfFloat (11 bits) only where float targets cannot be rendered
        const type = renderer.extensions.has('EXT_color_buffer_float') ? FloatType : HalfFloatType
        const options = (w: number, h: number, depthBuffer: boolean) => ({
            size: {width: w, height: h},
            type,
            format: RGBAFormat,
            colorSpace: NoColorSpace,
            depthBuffer,
            samples: 0,
            generateMipmaps: false,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
        })
        if (!this._layerTarget) {
            this._layerTarget = this._targetManager.createTarget<WebGLRenderTarget>(options(width, height, true))
            this._layerTarget.texture.name = 'TransmissionPeelPass.layer'
        } else if (this._layerTarget.width !== width || this._layerTarget.height !== height) {
            this._layerTarget.setSize(width, height)
        }
        if (!this._atlas) {
            this._atlas = this._targetManager.createTarget<WebGLRenderTarget>(options(width * 2, height * rows, false))
            this._atlas.texture.name = 'TransmissionPeelPass.target'
        } else if (this._atlas.width !== width * 2 || this._atlas.height !== height * rows) {
            this._atlas.setSize(width * 2, height * rows)
        }
        return this._atlas
    }

    dispose(): void {
        if (this._atlas) this._targetManager.disposeTarget(this._atlas as any)
        if (this._layerTarget) this._targetManager.disposeTarget(this._layerTarget as any)
        this._atlas = undefined
        this._layerTarget = undefined
        this._objects.length = 0
        this._objectSet.clear()
        this.media.dispose()
        this.material.dispose()
        this._copyMaterial.dispose()
        this._fsQuad.dispose()
    }
}

/**
 * The override material of {@link TransmissionPeelPass}: front and back faces, the outward view normal (octahedral),
 * the view z and the material index + 1; from layer 1 on, a fragment not behind the previous layer at its pixel is
 * discarded (`if (viewPosition.z >= previous.x - eps) discard`). Skinning, morph
 * targets, batching, clipping planes, the displacement map, the alpha cut and the flat shading of the material as
 * TransmissionBackfaceMaterial;
 * a group of a multi-material mesh whose material is not peeled is collapsed.
 */
export class TransmissionPeelMaterial extends ShaderMaterial {
    constructor(private readonly _pass: TransmissionPeelPass) {
        super({
            uniforms: {
                peelMaterial: {value: 0},
                peelEnabled: {value: 1},
                peelLayer: {value: 0},
                tPeelPrevious: {value: null},
                peelPreviousTile: {value: new Vector4()},
                peelHalfFloat: {value: 0}, // the atlas is HalfFloat
                ...displacementUniforms(),
                ...alphaCutUniforms(),
            },
            vertexShader: glsl`
                #include <common>
                #include <batching_pars_vertex>
                #include <uv_pars_vertex>
                #include <displacementmap_pars_vertex>
                #include <morphtarget_pars_vertex>
                #include <skinning_pars_vertex>
                #include <logdepthbuf_pars_vertex>
                #include <clipping_planes_pars_vertex>
                uniform float peelEnabled;
                varying vec3 vPeelNormal;
                varying float vPeelViewZ;
                #ifdef FLAT_SHADED
                varying vec3 vPeelViewPosition;
                #endif
                void main() {
                    #include <uv_vertex>
                    #include <batching_vertex>
                    #include <beginnormal_vertex>
                    #include <morphinstance_vertex>
                    #include <morphnormal_vertex>
                    #include <skinbase_vertex>
                    #include <skinnormal_vertex>
                    #include <defaultnormal_vertex>
                    #include <begin_vertex>
                    #include <morphtarget_vertex>
                    #include <skinning_vertex>
                    #include <displacementmap_vertex>
                    #include <project_vertex>
                    #include <logdepthbuf_vertex>
                    #include <clipping_planes_vertex>
                    vPeelNormal = transformedNormal; // DoubleSide: not flipped (no FLIP_SIDED), the outward normal
                    vPeelViewZ = mvPosition.z;
                    #ifdef FLAT_SHADED
                    vPeelViewPosition = mvPosition.xyz;
                    #endif
                    if (peelEnabled < 0.5) gl_Position = vec4(0., 0., 2., 1.); // outside the clip volume
                }
            `,
            fragmentShader: glsl`
                #include <common>
                #include <logdepthbuf_pars_fragment>
                #include <clipping_planes_pars_fragment>
                ${alphaCutParsFragment}
                uniform float peelMaterial;
                uniform float peelLayer;
                uniform sampler2D tPeelPrevious;
                uniform vec4 peelPreviousTile; // the tile of the previous layer in tPeelPrevious, in texels
                uniform float peelHalfFloat;
                varying vec3 vPeelNormal;
                varying float vPeelViewZ;
                #ifdef FLAT_SHADED
                varying vec3 vPeelViewPosition;
                ${flatFaceNormal}
                #endif
                // Octahedral encoding (Cigolle et al. 2014, JCGT 3(2), listing 1), as TransmissionBackfaceMaterial
                vec2 peelOctEncode(const in vec3 v) {
                    vec2 p = v.xy / (abs(v.x) + abs(v.y) + abs(v.z));
                    return v.z <= 0. ? (1. - abs(p.yx)) * vec2(p.x >= 0. ? 1. : -1., p.y >= 0. ? 1. : -1.) : p;
                }
                void main() {
                    #include <clipping_planes_fragment>
                    ${alphaCutFragment}
                    // the view z at the precision of the atlas, compared and written: a HalfFloat atlas keeps 11 bits,
                    // so the stored z of a surface is its own z rounded, and the unrounded one would be behind it
                    // (the same surface in every layer)
                    float peelViewZ = peelHalfFloat > 0.5 ? unpackHalf2x16(packHalf2x16(vec2(vPeelViewZ, 0.))).x : vPeelViewZ;
                    if (peelLayer > 0.5) {
                        vec4 previous = texelFetch(tPeelPrevious, ivec2(peelPreviousTile.xy) + ivec2(gl_FragCoord.xy), 0);
                        // nothing in the previous layer: nothing behind it either; else keep only what is behind it.
                        // The same fragment has the same view z in every layer (same vertices, same interpolation),
                        // the epsilon only keeps nearly coplanar surfaces from flickering
                        if (previous.a < 0.5 || peelViewZ >= previous.b - max(1e-6, abs(previous.b) * 1e-6)) discard;
                    }
                    #include <logdepthbuf_fragment>
                    #ifdef FLAT_SHADED
                    vec3 peelNormal = transmissionFlatNormal(vPeelViewPosition); // the face, as the material shades it
                    #else
                    vec3 peelNormal = normalize(vPeelNormal);
                    #endif
                    gl_FragColor = vec4(peelOctEncode(peelNormal), peelViewZ, peelMaterial + 1.);
                }
            `,
            side: DoubleSide,
            blending: NoBlending,
            depthTest: true,
            depthWrite: true,
            clipping: true,
        })
    }

    /**
     * Sets the layer rendered next: `previous` is the atlas with the layer before at `previousTile` (null for layer 0).
     */
    setLayer(layer: number, previous: WebGLRenderTarget['texture'] | null, previousTile: Vector4): void {
        this.uniforms.peelLayer.value = layer
        this.uniforms.tPeelPrevious.value = previous
        this.uniforms.peelPreviousTile.value.copy(previousTile)
    }

    /**
     * @internal for the pass, before a render: compiles the displacement in when a peeled material of `objects` has a
     * displacement map ({@link compileDisplacement}).
     */
    updateDisplacement(objects: Iterable<Object3D>): void {
        compileDisplacement(this, objects, m => this._pass.drawsMaterial(m))
    }

    // Called by three for each object (and group) drawn with this override material.
    onBeforeRender(renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: BufferGeometry, object: Object3D, group: Group) {
        const material = (object as any).material as Material | Material[] | undefined
        const groupMaterial = Array.isArray(material) ? material[(group as any)?.materialIndex ?? 0] : material
        copyLocalClipping(this, groupMaterial, renderer)
        copyAlphaCut(this, groupMaterial)
        copyFlatShading(this, groupMaterial)
        copyDisplacement(this, groupMaterial)
        // only the objects the pass collected: another object on its layer, which the camera's own layers exclude, is
        // drawn too (as in TransmissionBackfaceMaterial)
        const drawn = this._pass.peels(object) && this._pass.drawsMaterial(groupMaterial)
        this.uniforms.peelMaterial.value = drawn ? this._pass.media.index.get(groupMaterial!) ?? 0 : 0
        this.uniforms.peelEnabled.value = drawn ? 1 : 0
        this.uniformsNeedUpdate = true
    }
}
