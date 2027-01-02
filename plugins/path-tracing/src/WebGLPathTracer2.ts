import {
    serialize,
    uiButton,
    uiFolderContainer,
    uiNumber,
    uiSlider,
    uiToggle,
    uiVector,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import {WebGLPathTracer} from 'three-gpu-pathtracer'

/**
 * three-gpu-pathtracer (0.0.23, and 0.0.24) looks for the lamps from the point where the next bounce starts. When a rough surface
 * bounces a ray into itself, that point is below the surface, and the surface shadows itself: up to a quarter of the light of every
 * lamp was lost. A lamp below the surface does not count, so the rays to the lamps always start above it.
 */
function keepLampLight(material: {fragmentShader: string}) {
    const there = 'directLightContribution( - ray.direction, surf, state, hitPoint )'
    if (material.fragmentShader.split(there).length !== 2) throw new Error('three-gpu-pathtracer changed: its direct light is not where it was')
    material.fragmentShader = material.fragmentShader.replace(
        there,
        'directLightContribution( - ray.direction, surf, state, stepRayOrigin( ray.origin, ray.direction, surf.faceNormal, surfaceHit.dist ) )'
    )
}

@uiFolderContainer('Path Tracer')
export class WebGLPathTracer2 extends WebGLPathTracer {
    constructor(renderer: WebGLRenderer) {
        super(renderer)
        this.rasterizeScene = false
        this.renderToCanvas = false
        // this.tiles.set(1, 1)
        const self = this as any
        for (const tracer of [self._pathTracer, self._lowResPathTracer]) if (tracer) keepLampLight(tracer.material)
    }

    @uiNumber(undefined, {readOnly: true})
    readonly declare samples: number
    // @uiImage(undefined, {readOnly: true})
    readonly declare target: WebGLRenderTarget
    @uiVector(undefined)
    readonly declare tiles: Vector2

    @uiToggle()
    @serialize()
    declare multipleImportanceSampling: boolean
    @uiSlider(undefined, [1, 100], 1)
    @serialize()
    declare bounces: number
    @uiSlider(undefined, [1, 100], 1)
    @serialize()
    declare transmissiveBounces: number
    @uiNumber()
    @serialize()
    declare filterGlossyFactor: number

    @uiNumber()
    declare renderDelay: number
    @uiNumber()
    declare minSamples: number
    @uiNumber()
    declare fadeDuration: number
    @uiToggle()
    declare enablePathTracing: boolean
    @uiToggle()
    declare pausePathTracing: boolean
    @uiToggle()
    declare dynamicLowRes: boolean
    @uiNumber()
    declare lowResScale: number
    @uiNumber()
    declare renderScale: number
    @uiToggle()
    declare synchronizeRenderSize: boolean
    // @uiToggle()
    //     rasterizeScene: boolean
    // @uiToggle()
    //     renderToCanvas: boolean
    @uiVector()
    @serialize()
    declare textureSize: Vector2

    @uiSlider('Emissive Multiplier', [0, 1000], 0.1)
    @serialize()
        emissiveMultiplier = 1

    @uiButton()
    updateCamera() {
        super.updateCamera()
    }

    protected _materials: any[] = []
    @uiButton()
    updateMaterials() {
        this._materials.forEach((material: any) => {
            material.userData.__emissiveIntensity = material.emissiveIntensity
            material.emissiveIntensity *= this.emissiveMultiplier
            // a zero distance absorbs everything in the path tracer: trace with a long one, and put the value back after
            if (material.attenuationDistance < 0.00001) {
                material.userData.__attenuationDistance = material.attenuationDistance
                material.attenuationDistance = 10000
            }
        })
        super.updateMaterials()
        // this.ptMaterial.materials.updateFrom(this.sceneInfo.materials, this.sceneInfo.textures)
        //
        this._materials.forEach((material: any) => {
            if (material.userData.__emissiveIntensity !== undefined) {
                material.emissiveIntensity = material.userData.__emissiveIntensity
                delete material.userData.__emissiveIntensity
            }
            if (material.userData.__attenuationDistance !== undefined) {
                material.attenuationDistance = material.userData.__attenuationDistance
                delete material.userData.__attenuationDistance
            }
        })
    }

    @uiButton()
    updateLights() {
        super.updateLights()
    }

    @uiButton()
    updateEnvironment() {
        super.updateEnvironment()
    }

    // @uiButton()
    // renderSample() {super.renderSample()}
    @uiButton()
    reset() {
        super.reset()
    }

    /**
     * three-gpu-pathtracer 0.0.23 disposes `_renderQuad`, which does not exist (the quad is `_quad`), and throws. Fixed in
     * 0.0.25, which needs three r185. This also disposes the low resolution path tracer.
     */
    dispose() {
        const self = this as any
        self._quad?.dispose()
        self._quad?.material.dispose()
        self._pathTracer?.dispose()
        self._lowResPathTracer?.dispose()
    }

}
