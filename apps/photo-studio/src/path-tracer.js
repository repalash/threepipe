import {Matrix4, Vector4} from 'three'
import {getLights} from 'three-gpu-pathtracer/src/core/utils/sceneUpdateUtils.js'
import {WebGLPathTracer2} from '@threepipe/plugin-path-tracing/WebGLPathTracer2'
import {projectionGLSL} from './profiles.js'

// What the studio needs of three-gpu-pathtracer's shader and it does not have: [the code there, the code here].
const patches = [
    // The beam pattern of a light (profiles.js), the same as in the real-time view, for the light seen, reflected and sampled.
    [
        'struct LightRecord {',
        projectionGLSL +
            `
    uniform mat4 pupil[8];
    uniform vec4 cutoff[8];
    uniform sampler2D plate;
    uniform mat4 plateView;
    uniform bool plateOfSet;
    uniform float plateFar;
    float pupilTransmission(uint i,vec3 p){
        if(i>=8u)return 1.;
        return beamMask((pupil[i]*vec4(p,1.)).xyz,cutoff[i]);
    }
    struct LightRecord {`,
    ],
    ['lightRec.direction = rayDirection;', '$& lightRec.emission *= pupilTransmission(l,rayOrigin);'],
    ['result = randomAreaLightSample( light, rayOrigin, ruv.yz );', '$& result.emission *= pupilTransmission(l,rayOrigin);'],
    // The backdrop, and a set, show as they are in the photo: a picture of them without the subject (trace.js), for what the camera sees
    // of them, straight or through glass or in a reflection. What is outside the frame is traced, but the floor: it goes on.
    [
        'if ( material.matte && state.firstRay ) {',
        `
    if ( material.matte ) {
        vec4 onPlate = plateView * vec4( ray.origin + ray.direction * surfaceHit.dist, 1. );
        vec2 at = onPlate.xy / max( onPlate.w, 1.e-6 ) * .5 + .5;
        bool inFrame = onPlate.w > 0. && all( lessThan( abs( at - .5 ), vec2( .5 ) ) );
        if ( inFrame || state.firstRay || ! plateOfSet ) {
            if ( onPlate.w <= 0. ) at = vec2( .5, 0. );
            gl_FragColor.rgb += textureLod( plate, clamp( at, vec2( .002 ), vec2( .998 ) ), 0. ).rgb * state.throughputColor;
            break;
        }
    }
    if ( false ) {`,
    ],
    // A walk-in studio is the picture of the room, as far from the product as its walls. Beside the frame: what is around the product.
    [
        'gl_FragColor.rgb += sampleBackground( ray.direction, rand2( 2 ) ) * state.throughputColor;',
        `
    if ( plateFar > 0. ) {
        vec4 onPlate = plateView * vec4( ray.origin + ray.direction * plateFar, 1. );
        vec2 at = onPlate.xy / max( onPlate.w, 1.e-6 ) * .5 + .5;
        bool inFrame = onPlate.w > 0. && all( lessThan( abs( at - .5 ), vec2( .5 ) ) );
        gl_FragColor.rgb += state.throughputColor * ( inFrame || state.firstRay
            ? textureLod( plate, clamp( at, vec2( .002 ), vec2( .998 ) ), 0. ).rgb
            : environmentIntensity * sampleEquirectColor( envMapInfo.map, mat3( environmentRotation ) * ray.direction ) );
    } else $&`,
    ],
    // clearcoatEval() written out: with its inout color, a coated metal came out black on some GPUs.
    [
        'cpdf = clearcoatEval( clearcoatWo, clearcoatWi, clearcoatHalfVector, surf, color );',
        `
    float cr = surf.filteredClearcoatRoughness;
    float Gc = ggxShadowMaskG2( clearcoatWi, clearcoatWo, cr );
    float Dc = ggxDistribution( clearcoatHalfVector, cr );
    float Fc = schlickFresnel( dot( clearcoatWi, clearcoatHalfVector ), 0.04 );
    color = color * ( 1.0 - surf.clearcoat * Fc ) + Fc * Dc * Gc * surf.clearcoat / max( 4.0 * abs( clearcoatWo.z ), 1.e-6 );
    cpdf = ggxPDF( clearcoatWo, clearcoatHalfVector, cr ) / max( 4.0 * dot( clearcoatWi, clearcoatHalfVector ), 1.e-6 );`,
    ],
    // Polished glass and cut stones: reflect or refract by the Fresnel term, whose probabilities cancel its weights. Far less noise.
    [
        'state.isShadowRay = scatterRec.specularPdf < rand( 4 );',
        `
    if ( surf.transmission > .95 && surf.roughness < .01 && ! surf.thinFilm ) {
        vec3 refracted = refract( ray.direction, surf.normal, surf.eta );
        float fr = schlickFresnel( clamp( -dot( ray.direction, surf.normal ), 0., 1. ), surf.f0 );
        bool mirror = dot( refracted, refracted ) < .001 || rand( 15 ) < fr;
        scatterRec.direction = mirror ? reflect( ray.direction, surf.normal ) : refracted;
        scatterRec.color = mirror ? vec3( 1. ) : surf.color;
        scatterRec.pdf = 1.;
        scatterRec.specularPdf = 1.;
    }
    $&`,
    ],
]
export function patchMaterial(material) {
    for (const [there, here] of patches) {
        if (material.fragmentShader.split(there).length !== 2)
            throw Error('three-gpu-pathtracer changed: "' + there + '" is not in its shader once')
        material.fragmentShader = material.fragmentShader.replace(there, here)
    }
    Object.assign(material.uniforms, {plate: {value: null}, plateView: {value: new Matrix4()}, plateOfSet: {value: false}, plateFar: {value: 0}})
    material.uniforms.pupil = {value: Array.from({length: 8}, () => new Matrix4())}
    material.uniforms.cutoff = {value: Array.from({length: 8}, () => new Vector4(0, 1, 0, 0))}
}

// The path tracer of threepipe's plugin, with the studio's lights: `userData.beam` of a light is its pattern.
export class StudioPathTracer extends WebGLPathTracer2 {
    constructor(renderer) {
        super(renderer)
        patchMaterial(this._pathTracer.material)
    }
    /** The picture of the backdrop, and the camera it was taken with (in the units of the traced scene). */
    /** `far`: how far away what it shows is, where the traced scene has nothing; 0: it has everything */
    setPlate(texture, camera, ofSet, far = 0) {
        const {plate, plateView, plateOfSet, plateFar} = this._pathTracer.material.uniforms
        camera.updateMatrixWorld()
        plate.value = texture
        plateView.value.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix)
        plateOfSet.value = ofSet
        plateFar.value = far
    }
    updateLights() {
        const {pupil, cutoff} = this._pathTracer.material.uniforms
        // in the order the shader has the lights, which is not the scene's
        getLights(this.scene)
            .slice(0, 8)
            .forEach((lamp, i) => {
                pupil.value[i].copy(lamp.matrixWorld).invert()
                cutoff.value[i].fromArray(lamp.userData.beam || [0, 1, 0, 0])
            })
        super.updateLights()
    }
}
