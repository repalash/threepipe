import {profileMap, trace} from './crystal.js'
import * as T from 'threepipe'

// Aster 01. All design dimensions below are millimetres; the mesh positions are metres.
const tau = Math.PI * 2
const axis = y => {
    const t = Math.min(1, y / 106)
    return -11.5 + t * (39 - 21 * t)
}

// Cross-sections, from the recessed underside up to the neck. The lift of the
// left and right edges is different, but the contact ring is perfectly planar.
const form = [
    [0, 1.65, 0],
    [21, 1.42, 10],
    [28, 0.92, 13.4],
    [31, 0.16, 15.7],
    [31.9, 0, 16.2],
    [33, 0, 16.75],
    [34.1, 0.36, 17.25],
    [35.5, 1.75, 18.15],
    [37.8, 6.4, 19.95],
    [41.7, 17, 22],
    [46.1, 32, 23.55],
    [48.4, 47, 24.2],
    [48.45, 61, 24.1],
    [46.6, 75, 23],
    [42.65, 86, 21.2],
    [36.5, 94, 18.9],
    [28.8, 99.8, 16.45],
    [20, 103.25, 14.2],
    [16, 104.45, 13.5],
    [14.4, 105.5, 13.45],
    [13.95, 107.1, 13.4],
    [13.6, 107.8, 13.05],
    [0, 107.8, 0],
]

function interpolate(profile, index, t) {
    const p = profile[index],
        q = profile[index + 1]
    const prev = profile[index - 1] || p,
        next = profile[index + 2] || q
    return p.map((v, k) => {
        const m = (q[k] - prev[k]) * 0.5,
            n = (next[k] - v) * 0.5
        return v + t * (m + t * (3 * (q[k] - v) - 2 * m - n + t * (2 * (v - q[k]) + m + n)))
    })
}

// A welded pole at each end avoids coincident triangles. Sharing the first
// and last meridian also avoids a vertical reflection seam through the print.
function loft(profile, point, steps = 192, subs = 1) {
    const pos = [],
        uv = [],
        triangles = [],
        rows = (profile.length - 1) * subs
    let prior = 0
    for (let row = 0; row <= rows; row++) {
        const r = row === rows ? profile.at(-1) : interpolate(profile, Math.floor(row / subs), (row % subs) / subs)
        const start = pos.length / 3
        const count = row === rows || row === 0 ? 1 : steps
        for (let i = 0; i < count; i++) {
            const [x, y, z] = point(r, (tau * i) / steps)
            pos.push(x / 1000, y / 1000, z / 1000)
            uv.push(i / steps, row / rows)
        }
        if (row)
            for (let i = 0; i < steps; i++) {
                const j = (i + 1) % steps
                if (row === 1) triangles.push(0, start + j, start + i)
                else if (row === rows) triangles.push(prior + i, prior + j, start)
                else triangles.push(prior + i, prior + j, start + i, start + i, prior + j, start + j)
            }
        prior = start
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(triangles)
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    return geo
}

function bodyPoint([rx, y, rz], a) {
    const s = Math.sin(a),
        c = Math.cos(a)
    const smooth = T.MathUtils.smoothstep
    const amount = smooth(y, 0.5, 8) * (1 - smooth(y, 94, 105))
    // Broad calm panels, with rounded scallops that gather under the shoulder.
    const side = smooth(Math.abs(s), 0.3, 0.56)
    const phase = 34 * (a + 0.065 * Math.sin((y - 38) * 0.026))
    const relief = amount * side * (0.63 * Math.cos(phase) - 0.106 * Math.cos(2 * phase))
    const breadth = 1 + 0.118 * s * s * c * c * 4
    const drift = amount * (0.043 * s * c + 0.012 * Math.sin(3 * a))
    return [
        axis(y) + s * (rx * breadth * (1 + 0.068 * (1 - smooth(y, 96, 105))) + relief),
        Math.max(0, y),
        rz * c * (breadth + drift) + relief * c,
    ]
}

// One refractive surface in the WebGL preview. Integrate the optical path
// through the fill inside that surface, since the stock transmission target
// contains only opaque objects. Keep air, the heavy glass foot and specular
// highlights untinted. This is a homogeneous fill approximation to nested IORs.
function addFill(shader) {
    shader.uniforms.bodyField = {value: this.bodyField}
    shader.uniforms.ink = {value: this.ink}
    const fields = 'varying mat3 flaskFrame; varying vec3 flaskP, flaskN, flaskI;\n'
    shader.vertexShader =
        fields +
        shader.vertexShader.replace(
            '#include <project_vertex>',
            `
        #include <project_vertex>
        flaskFrame=mat3(modelViewMatrix);flaskP = position * 1000.;
        flaskN = normal;
        flaskI = (isOrthographic ? vec3(0.,0.,-1.) : mvPosition.xyz) * mat3(modelViewMatrix);
    `
        )
    shader.fragmentShader =
        fields +
        trace +
        `
        uniform sampler2D ink;
        float inFlask(vec3 p) {
            float t = clamp(p.y / 106., 0., 1.);
            float x = p.x + 11.5 - t*(39.-21.*t);
            float u = (p.y - 53.) / 53.;
            float shoulder = max(0., (p.y - 77.) / 23.);
            vec2 radii = vec2(48., 19.8) - vec2(14.,6.)*u*u
                         - vec2(10.,3.)*shoulder*shoulder;
            vec2 h = vec2(x,p.z) / max(radii, vec2(1.));
            vec2 h2 = h*h;
            float edge = 10. * (1. - dot(h2, vec2(1.)) + .64*min(1.,h2.x*h2.y));
            float base = p.y - (sourceUV[0].x>.5?6.5+.047*x+.0011*x*x:14.5+.145*x+.0024*x*x);
            float top = 92.5 + .6*exp(-max(0.,edge)*2.) - p.y;
            return min(edge, min(base, top));
        }
        vec3 flaskAbsorption() {
            vec3 ray = refract(normalize(flaskI), normalize(flaskN), 1. / 1.43);
            float path = 0., last = inFlask(flaskP), wall = 0.;
            // Fractional crossings keep the meniscus smooth even at macro scale.
            for(int k=1;k<=24;k++) {
                float d = inFlask(flaskP + ray*(4.25*float(k)));
                float positive = max(0., max(d,last));
                path += clamp(positive/max(.00001,abs(d-last)),0.,1.);
                wall += max(0., 1. - abs(d)*1.7);
                last = d;
            }
            vec3 density = vec3(.0021,.022,.101);
            return exp(-density*(4.25*path) - vec3(.022,.044,.065)*min(wall,5.));
        }
    ` +
        shader.fragmentShader.replace(
            '#include <transmission_fragment>',
            `
        #include <transmission_fragment>
        vec2 printUV = (flaskP.xy - vec2(4.,62.))/vec2(36.,9.) + .5;
        float asterInk = texture2D(ink,printUV).a * step(10.,flaskP.z);
        vec3 p=flaskP;
        vec3 incoming=normalize(flaskI);
        vec3 through=refract(incoming,normalize(flaskN),1./1.46);
        vec3 N=exitSurface(p,through);
        vec3 leave=refract(through,-N,1.46);
        float energy=1.;
        for(int i=0;i<2;i++){
            if(dot(leave,leave)>.1)break;
            through=reflect(through,N);
            p-=N*.09;
            N=exitSurface(p,through);
            leave=refract(through,-N,1.46);
            energy*=.72;
        }
        if(dot(leave,leave)<.1){leave=reflect(through,N);energy*=.24;}
        vec3 viewRay=normalize(flaskFrame*leave);
        vec3 exitOrigin=-vViewPosition+flaskFrame*(p-flaskP)*.001;
        vec3 worldRay=inverseTransformDirection(viewRay,viewMatrix);
        float grazing=pow(1.-abs(dot(through,N)),3.);
        vec3 reflectedRear=reflect(through,N);
        vec3 flaskLight=totalDiffuse*(.09+.81*smoothstep(.1,1.,dot(leave,incoming)));
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
          vec3 internal=inverseTransformDirection(normalize(flaskFrame*reflectedRear),viewMatrix);
          flaskLight+=envMapIntensity*(.32*textureCubeUV(envMap, envMapRotation*worldRay,.048).rgb+
            (.058+.5*grazing)*textureCubeUV(envMap,envMapRotation*internal,.056).rgb);
        #endif
        #if NUM_RECT_AREA_LIGHTS > 0
          for(int j=0;j<NUM_RECT_AREA_LIGHTS;j++){
            RectAreaLight L=rectAreaLights[j];
            vec3 u=L.halfWidth,v=L.halfHeight,w=cross(u,v);
            float den=dot(viewRay,w);
            if(den<=0.)continue;
            float h=dot(L.position-exitOrigin,w)/den;
            if(h<=0.)continue;
            vec3 q=exitOrigin+h*viewRay-L.position;
            float edge=max(abs(dot(q,u))/dot(u,u),abs(dot(q,v))/dot(v,v));
            flaskLight+=.33*L.color*(1.-smoothstep(.91,1.08,edge));
          }
        #endif
        // Evaluate the liquid surface in the same local frame as the volume.
        float level=(92.5-flaskP.y)/min(-.001,refract(incoming,normalize(flaskN),1./1.46).y);
        vec3 meniscus=flaskP+level*refract(incoming,normalize(flaskN),1./1.46);
        float border=abs(length((meniscus.xz-vec2(6.3,0.))/vec2(32.4,15.45))-1.);
        float rimMask=step(0.,level)*step(level,72.)*smoothstep(.03,.15,-incoming.y);
        flaskLight=mix(flaskLight,vec3(.12,.042,.003),.8*rimMask*(1.-smoothstep(.01,.085,border)));
        flaskLight+=vec3(1.,.68,.31)*rimMask*exp(-border*border*2900.)*1.35;
        float fres=pow(1.-abs(dot(incoming,normalize(flaskN))),3.);
        if(sourceUV[0].x>.5){
           vec3 lightReturn=vec3(0.);
           for(int j=0;j<8;++j){
             vec3 incident=activeFlux[j];
             if(dot(incident,incident)<.00001)continue;
             float reach=beamAt(j,shadowWorld);
             lightReturn+=incident*(.28+.72*reach);
           }
           
           float collector=pow(1.-abs(dot(incoming,normalize(flaskN))),1.3);
           float baseFocus=exp(-pow(abs(flaskP.y-12.)*.049,2.));
           vec3 warm=vec3(1.,.56,.084);
           vec3 transmitted=lightReturn/(vec3(11.)+lightReturn);
           // Rear surface and foot return, scaled by illumination through the vessel.
           float topFall=.31+.69*(1.-smoothstep(18.,107.,flaskP.y));
           float shoulderBand=pow(1.-abs(dot(incoming,normalize(flaskN))),.83);
           // The curved rear wall collects light in the foot and the deep flutes.
           float foot=smoothstep(0.,9.,flaskP.y);
           float side=clamp(abs(dot(leave,incoming)),0.,1.);
           float edgeReturn=pow(max(0.,1.-abs(dot(N,through))),1.45);
           float focus=pow(abs(dot(normalize(flaskN),vec3(.78,.09,.616))),9.);
           float lowKey=smoothstep(5.,8.,sourceUV[0].x);
           transmitted*=.21+topFall*topFall*.83+shoulderBand*.32;
           vec3 inner=transmitted*warm*(1.18-.61*collector+baseFocus*.21);
           flaskLight=flaskLight*(.19+.31*side)*(.9-.41*lowKey)+inner*(.98-.39*lowKey);
           flaskLight+=transmitted*vec3(1.,.46,.035)*(focus*1.9+edgeReturn*.8);
           flaskLight*=mix(vec3(.22,.082,.028),vec3(1.),foot)*mix(vec3(1.,.52,.19),vec3(1.),smoothstep(.21,.96,side));
           energy=mix(.13,1.,energy);
           totalSpecular*=.83+.17*foot;
        }
        totalDiffuse = mix((flaskLight*energy+vec3(.066,.041,.012)*envMapIntensity)*(1.-.83*fres)*flaskAbsorption(), vec3(.011,.006,.003), asterInk);
        totalSpecular *= 1. - .86*asterInk;
    `
        )
}

// Print directly on the glass so its type never appears in the refraction buffer.
function printMask() {
    const paths = [
        [
            [
                [0, 0],
                [0.44, 1],
                [0.56, 1],
                [1, 0],
            ],
            [
                [0.19, 0.35],
                [0.81, 0.35],
            ],
        ],
        [
            [
                [0.94, 0.87],
                [0.84, 0.96],
                [0.68, 1],
                [0.36, 1],
                [0.19, 0.96],
                [0.09, 0.87],
                [0.08, 0.74],
                [0.14, 0.65],
                [0.28, 0.57],
                [0.74, 0.45],
                [0.89, 0.38],
                [0.95, 0.27],
                [0.93, 0.15],
                [0.82, 0.05],
                [0.64, 0],
                [0.35, 0],
                [0.15, 0.05],
                [0.04, 0.14],
            ],
        ],
        [
            [
                [0, 1],
                [1, 1],
            ],
            [
                [0.5, 1],
                [0.5, 0],
            ],
        ],
        [
            [
                [0.93, 1],
                [0.1, 1],
                [0.1, 0],
                [0.96, 0],
            ],
            [
                [0.1, 0.51],
                [0.83, 0.51],
            ],
        ],
        [
            [
                [0.11, 0],
                [0.11, 1],
                [0.65, 1],
                [0.82, 0.96],
                [0.91, 0.87],
                [0.94, 0.75],
                [0.91, 0.64],
                [0.82, 0.54],
                [0.65, 0.5],
                [0.11, 0.5],
            ],
            [
                [0.56, 0.5],
                [0.96, 0],
            ],
        ],
    ]
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 512
    const ctx = canvas.getContext('2d')
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 0.34
    ctx.lineJoin = 'round'
    ctx.translate(1024, 256)
    ctx.scale(56.8888889, -56.8888889)
    paths.forEach((strokes, i) => {
        for (const path of strokes) {
            ctx.beginPath()
            for (const [x, y] of path) ctx.lineTo((i - 2) * 6.8 + (x - 0.5) * 3.55, (y - 0.5) * 4.15)
            ctx.stroke()
        }
    })
    const tex = new T.CanvasTexture(canvas)
    tex.anisotropy = 4
    return tex
}

export function makeFlacon() {
    const bottle = new T.Group()
    bottle.name = 'Aster 01'
    function part(name, geo, material) {
        const mesh = new T.Mesh(geo, material)
        mesh.name = name
        mesh.castShadow = mesh.receiveShadow = true
        bottle.add(mesh)
        return mesh
    }
    const glass = new T.MeshPhysicalMaterial({
        name: 'Fluted crystal • amber fill',
        color: 0xfffcf7,
        metalness: 0,
        roughness: 0.038,
        transmission: 0.987,
        ior: 1.514,
        thickness: 0.043,
        attenuationColor: 0xfff8f0,
        attenuationDistance: 0.22,
        dispersion: 0.09,
    })
    glass.ink = printMask()
    const profiles = []
    for (let k = 4; k < 21; k++) for (let i = 0; i < 10; i++) profiles.push(interpolate(form, k, i / 10))
    profiles.push(form[21])
    glass.bodyField = profileMap(profiles, bodyPoint, axis)
    glass.onBeforeCompile = addFill
    glass.customProgramCacheKey = () => 'aster-fill-v1'
    part('Fluted crystal', loft(form, bodyPoint, 544, 6), glass)
    const chrome = new T.MeshPhysicalMaterial({
        name: 'Palladium',
        color: 0xebd6bf,
        metalness: 1,
        roughness: 0.102,
        clearcoat: 0.2,
        clearcoatRoughness: 0.08,
    })
    const gold = new T.MeshStandardMaterial({
        name: 'Champagne trim',
        color: 0xefc289,
        metalness: 1,
        roughness: 0.17,
    })
    const seal = new T.MeshStandardMaterial({
        name: 'Seal',
        color: 0x171313,
        roughness: 0.44,
        metalness: 0.15,
    })
    const centered = ([r, y], a) => [axis(106) + r * Math.sin(a), y, r * Math.cos(a)]
    part(
        'Ferrule',
        loft(
            [
                [0, 106],
                [13.3, 106],
                [13.85, 106.1],
                [14.22, 106.4],
                [14.35, 106.87],
                [14.35, 107.25],
                [14.1, 107.51],
                [14.04, 107.78],
                [14.04, 114.24],
                [13.85, 114.57],
                [13.42, 114.73],
                [0, 114.73],
            ],
            centered
        ),
        chrome
    )
    part(
        'Gold fillet',
        loft(
            [
                [0, 107.28],
                [14.15, 107.28],
                [14.28, 107.39],
                [14.28, 107.52],
                [14.13, 107.65],
                [0, 107.65],
            ],
            centered
        ),
        gold
    )
    part(
        'Inset gasket',
        loft(
            [
                [0, 114.43],
                [13.84, 114.43],
                [13.95, 114.58],
                [13.95, 115.58],
                [13.78, 115.7],
                [0, 115.7],
            ],
            centered
        ),
        seal
    )

    // The sloping reflected horizon comes from the machined, oblong cap profile.
    const crown = ([r, y], a) => {
        const x = r * Math.sin(a)
        const slope = 0.059 * (1 - T.MathUtils.smoothstep(y, 136, 140))
        return [axis(106) + x, y + slope * x, r * Math.cos(a) * 0.782]
    }
    part(
        'Cap • recessed lower lip',
        loft(
            [
                [0, 115.43],
                [22.3, 115.43],
                [23.1, 115.48],
                [23.5, 115.68],
                [23.7, 116.06],
                [23.7, 116.72],
                [23.45, 117.02],
                [0, 117.02],
            ],
            crown,
            256
        ),
        gold
    )
    part(
        'Cap • polished dome',
        loft(
            [
                [0, 116.37],
                [23.26, 116.37],
                [24.82, 116.42],
                [25.43, 116.56],
                [25.78, 116.79],
                [26.04, 117.13],
                [26.16, 117.58],
                [26.21, 118.26],
                [26.24, 124],
                [26.22, 132.8],
                [26.21, 135.28],
                [26.14, 135.86],
                [25.94, 136.25],
                [25.66, 136.56],
                [25.28, 136.8],
                [24.49, 137.13],
                [22.5, 137.66],
                [20, 138.23],
                [17, 138.79],
                [13, 139.35],
                [8, 139.79],
                [4, 139.96],
                [0, 140],
            ],
            crown,
            320
        ),
        chrome
    )
    return bottle
}
