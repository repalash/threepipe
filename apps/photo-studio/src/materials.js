import * as T from 'threepipe'
import {ASSETS} from './assets.js'

// The source pixels are sRGB. Divide by the measured channel means before
// modulating a tinted material, so swapping fabrics preserves the light level.
// label, mean RGB, contrast, approximate roughness, repeats per subject width
export const swatches = {
    paper: ['Studio paper', [0.807, 0.785, 0.758], 1.65, 0.78, 0.91],
    concrete: ['Polished concrete', [0.474, 0.461, 0.439], 1.7, 0.39, 0.57],
    oak: ['Herringbone oak', [0.736, 0.576, 0.397], 1, 0.53, 0.35],
    walnut: ['Oiled walnut', [0.358, 0.193, 0.1], 0.72, 0.47, 0.78],
    lime: ['Limewash', [0.913, 0.868, 0.796], 1.52, 0.87, 0.75],
    bench: ['Blackened zinc', [0.251, 0.246, 0.232], 1.25, 0.33, 0.65],
    aluminium: ['Brushed aluminium', [0.664, 0.667, 0.671], 1.84, 0.31, 1.32],
    silk: ['Diffusion silk', [0.931, 0.908, 0.856], 1.7, 0.68, 1.05],
    nylon: ['Ballistic nylon', [0.135, 0.136, 0.135], 0.52, 0.69, 1.26],
    rubber: ['Grip rubber', [0.159, 0.16, 0.162], 0.54, 0.7, 1.7],
}
export const equipment = {
    enamel: ['Magnesium powder coat', [0.145, 0.148, 0.152], 0.76, 0.46],
    carbon: ['Carbon twill', [0.161, 0.139, 0.131], 0.57, 0.31],
    curtain: ['Blackout velvet', [0.0775, 0.0794, 0.0863], 0.58, 0.96],
    deck: ['Scuffed epoxy', [0.567, 0.567, 0.565], 2.2, 0.41],
}
// Channel centers measured on the runtime maps. Keep the weave's relief
// independent of the color contrast and the room's lighting.
const detailInfo = {
    carbon: [0.508, 0.499, 0.406, 0.46],
    curtain: [0.537, 0.559, 0.607, 0.24],
    deck: [0.521, 0.537, 0.466, 0.48],
    enamel: [0.517, 0.527, 0.386, 0.42],
}
const textures = new Map()
export const surfaceImage = id => textures.get(id)?.image
let loading
export function readMaterials() {
    if (loading) return loading
    const loader = new T.TextureLoader()
    loading = Promise.all(
        [
            ...Object.keys({...swatches, ...equipment}),
            ...Object.keys(equipment).flatMap(id => ['detail/' + id + '-normal', 'detail/' + id + '-roughness']),
        ].map(async id => {
            try {
                const tex = await loader.loadAsync(ASSETS + 'textures/' + id + '.webp')
                tex.name = id
                tex.wrapS = tex.wrapT = T.MirroredRepeatWrapping
                tex.anisotropy = 4
                textures.set(id, tex)
            } catch (err) {
                console.warn('Could not load studio material', id, err)
            }
        })
    )
    return loading
}
export function surfaceControls() {
    const uniforms = {
        microN: {value: null},
        microR: {value: null},
        microBias: {value: new T.Vector4()},
        tileMap: {value: null},
        tileAverage: {value: new T.Vector3()},
        tileOptions: {value: new T.Vector4()},
    }
    function use(id, repeat, strength = 1) {
        const tex = textures.get(id)
        const [, avg, contrast, rough, scale] = swatches[id] || equipment[id] || swatches.paper
        const n = textures.get('detail/' + id + '-normal'),
            r = textures.get('detail/' + id + '-roughness')
        uniforms.microN.value = n || null
        uniforms.microR.value = r || null
        uniforms.microBias.value.set(...(n && r ? detailInfo[id] : [0, 0, 0, 0]))
        uniforms.tileMap.value = tex || textures.get('paper') || null
        uniforms.tileAverage.value.set(...avg)
        uniforms.tileOptions.value.set(repeat ?? scale, tex ? strength : 0, contrast, rough)
    }
    return {use, uniforms}
}
export const tileShader = `
uniform sampler2D tileMap;
uniform vec3 tileAverage;
uniform vec4 tileOptions;
vec3 surfaceGrain(vec2 pos){
    vec3 s=texture2D(tileMap,pos*tileOptions.x+vec2(.517,.448)).rgb;
    vec3 ratio=clamp(s/tileAverage,.08,3.5);
    vec3 ink=clamp(vec3(1.)+(ratio*ratio-1.)*tileOptions.z,.09,3.4);
    return mix(vec3(1.),ink,tileOptions.y);
}`
const coords = {
    floor: 'position.xy',
    sweep: 'vec2(position.x,position.y-position.z)',
    uv: 'uv',
    local: `
   vec3 m=position,nn=normal;
   #ifdef USE_INSTANCING
     m=(instanceMatrix*vec4(m,1.)).xyz;
     nn=normalize(mat3(instanceMatrix)*normal);
   #endif
   vec3 axis=abs(nn);
   tileUV=axis.y>max(axis.x,axis.z)?m.xz:(axis.x>axis.z?m.zy:m.xy);`,
}
// Use local or instance coordinates so textiles stay anchored as fixtures move.
export function finish(mat, id, repeat = 1, projection = 'local', strength = 1) {
    const controls = surfaceControls(),
        previous = mat.onBeforeCompile,
        key = mat.customProgramCacheKey()
    controls.use(id, repeat, strength)
    mat.userData.finish = {id, repeat, projection, strength} // for scripts/objects: a GLB has no shader of ours
    mat.customProgramCacheKey = () => key + '-surface2-' + projection + '-' + (equipment[id] || projection === 'floor' ? 'pbr' : 'basic')
    mat.onBeforeCompile = function (s, r) {
        previous.call(this, s, r)
        Object.assign(s.uniforms, controls.uniforms)
        const assign = projection === 'local' ? coords.local : 'tileUV=' + coords[projection] + ';'
        s.vertexShader =
            'varying vec2 tileUV;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + assign + '\n')
        const detail = equipment[id] || projection === 'floor'
        const extra = detail ? 'uniform sampler2D microN,microR;uniform vec4 microBias;\n' : ''
        s.fragmentShader =
            extra +
            'varying vec2 tileUV;\n' +
            tileShader +
            '\n' +
            s.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `
       #include <color_fragment>
       vec3 textile=surfaceGrain(tileUV);
       float relief=dot(textile,vec3(.24,.65,.11))-1.;
       diffuseColor.rgb*=textile;
       ${
           detail
               ? `vec2 microUV=tileUV*tileOptions.x+vec2(.517,.448);
       vec2 microXY=(texture2D(microN,microUV).rg-microBias.xy)*2.*microBias.w;
       microXY*=1.-2.*mod(floor(microUV),2.);
       float microRough=texture2D(microR,microUV).r-microBias.z;`
               : ''
       }
    `
                )
                .replace(
                    '#include <roughnessmap_fragment>',
                    `
       #include <roughnessmap_fragment>
       ${detail ? 'if(microBias.w>0.) roughnessFactor=clamp(roughnessFactor+microRough*.72,.145,.98); else' : ''}
       roughnessFactor=clamp(roughnessFactor-clamp(relief*.126,-.135,.096),.138,.98);
    `
                )
                .replace(
                    '#include <normal_fragment_maps>',
                    `
       #include <normal_fragment_maps>
       // Small slopes from filtered luminance detail, with no extra normal texture.
       vec3 tx=dFdx(-vViewPosition),ty=dFdy(-vViewPosition);
       vec3 slope=tx/max(length(tx),1e-8)*dFdx(relief)+ty/max(length(ty),1e-8)*dFdy(relief);
       ${
           detail
               ? `if(microBias.w>0.){
          vec2 stx=dFdx(tileUV),sty=dFdy(tileUV);
          vec3 t=cross(ty,normal)*stx.x+cross(normal,tx)*sty.x;
          vec3 b=cross(ty,normal)*stx.y+cross(normal,tx)*sty.y;
          normal=normalize(normal+(t*microXY.x+b*microXY.y)*inversesqrt(max(1e-12,max(dot(t,t),dot(b,b)))));
       }else`
               : ''
       }
       normal=normalize(normal-slope*.086);
    `
                )
    }
    return controls
}
