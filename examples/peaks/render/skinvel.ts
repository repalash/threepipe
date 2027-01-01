import {DataTexture, FloatType, NearestFilter, RGBAFormat, Skeleton, SkinnedMesh, ThreeViewer} from 'threepipe'

const PARS = /* glsl */`
#ifdef USE_SKINNING
uniform highp sampler2D prevBoneTexture;
uniform float prevSkin;
mat4 getPrevBoneMatrix(const in float i) {
    int size = textureSize(prevBoneTexture, 0).x;
    int j = int(i) * 4;
    int x = j % size;
    int y = j / size;
    return mat4(texelFetch(prevBoneTexture, ivec2(x, y), 0), texelFetch(prevBoneTexture, ivec2(x + 1, y), 0),
        texelFetch(prevBoneTexture, ivec2(x + 2, y), 0), texelFetch(prevBoneTexture, ivec2(x + 3, y), 0));
}
#endif
`

const PREV = /* glsl */`
#ifdef USE_SKINNING
    if (prevSkin > 0.5) {
        // the vertex skinned with last frame's bones: the motion of the parts relative to the mesh (wheel spin,
        // suspension, the driver) reaches the velocity buffer, not only the mesh's own motion
        vec4 sv = bindMatrix * vec4(position, 1.0);
        vec4 sk = getPrevBoneMatrix(skinIndex.x) * sv * skinWeight.x + getPrevBoneMatrix(skinIndex.y) * sv * skinWeight.y
            + getPrevBoneMatrix(skinIndex.z) * sv * skinWeight.z + getPrevBoneMatrix(skinIndex.w) * sv * skinWeight.w;
        // the bone matrices are world space (bones under the moving root, attached bind mode): the sum is already
        // last frame's world position; bindMatrixInverse and modelMatrixPrevious would count the root's motion twice
        vWorldPositionPrevious = sk.xyz;
    } else
#endif
    vWorldPositionPrevious = (modelMatrixPrevious * mvPosition).xyz;`

/**
 * Motion vectors for a skinned model: the velocity buffer's material skins the previous position with the previous
 * frame's bone matrices (kept in a texture of the same layout as the skeleton's), so TAA and the GI denoiser
 * reproject the jeep's wheels, suspension and driver correctly. Call capture() once per frame before the bones move.
 * For a skeleton whose bones sit under the moving root with the default attached bind mode (the jeep's).
 */
export function skinVelocity(viewer: ThreeViewer, skeleton: Skeleton, meshes: SkinnedMesh[]) {
    let tex: DataTexture | undefined
    let mat: any
    const material = () => {
        if (mat) return mat
        const pass = (viewer.renderManager as any)._composer?.passes?.find((p: any) => p.passId === 'velocityBuffer')
        const m = pass?.overrideMaterial
        if (!m || typeof m.vertexShader !== 'string') return undefined
        // the production build minifies the shader text: match the line whatever its spacing
        const line = /vWorldPositionPrevious\s*=\s*\(\s*modelMatrixPrevious\s*\*\s*mvPosition\s*\)\.xyz\s*;/
        if (!line.test(m.vertexShader) || !m.vertexShader.includes('#include <skinning_pars_vertex>')) return undefined
        m.vertexShader = m.vertexShader.replace('#include <skinning_pars_vertex>', '#include <skinning_pars_vertex>\n' + PARS).replace(line, '\n' + PREV + '\n')
        m.extraUniformsToUpload ??= {}
        m.extraUniformsToUpload.prevSkin = {value: 0}
        m.extraUniformsToUpload.prevBoneTexture = {value: null}
        m.needsUpdate = true
        return mat = m
    }
    meshes.forEach(mesh => {
        const before = mesh.onBeforeRender, after = mesh.onAfterRender
        mesh.onBeforeRender = function(...a: any[]) {
            const m = material()
            if (m && tex) { m.extraUniformsToUpload.prevSkin.value = 1; m.extraUniformsToUpload.prevBoneTexture.value = tex }
            return (before as any).apply(this, a)
        }
        mesh.onAfterRender = function(...a: any[]) {
            if (mat) mat.extraUniformsToUpload.prevSkin.value = 0
            return (after as any).apply(this, a)
        }
    })
    return {
        /** Keeps the bone matrices of the frame drawn last (before this frame moves the bones). */
        capture() {
            const bt = skeleton.boneTexture
            if (!bt) return
            const src = skeleton.boneMatrices
            if (!tex || tex.image.width !== bt.image.width) {
                tex = new DataTexture(new Float32Array(bt.image.width * bt.image.height * 4), bt.image.width, bt.image.height, RGBAFormat, FloatType)
                tex.minFilter = tex.magFilter = NearestFilter
            }
            ;(tex.image.data as any as Float32Array).set(src)
            tex.needsUpdate = true
        },
    }
}
