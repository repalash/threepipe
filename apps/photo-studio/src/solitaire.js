import * as T from 'threepipe'

const {sin, cos, PI, abs, hypot, tan, max, min} = Math
const rad = PI / 180
const smooth = (t, a, b) => T.MathUtils.smoothstep(t, a, b)
const v = (x, y, z) => new T.Vector3(x, y, z)

// Fabricate a seamless comfort-fit shank from a rounded rectangular blank.
// All dimensions here are mm. The final assembly is converted to meters.
function shank() {
    const vertices = [],
        faces = [],
        cache = new Map()
    const A = 368,
        B = 76,
        C = 38
    function vertex(i, j, k) {
        const id = (i * (B + 1) + j) * (C + 1) + k
        if (cache.has(id)) return cache.get(id)
        // Denser edge samples keep specular highlights smooth on the small fillets.
        const edge = t => 1.34 * t - 0.34 * t * t * t
        let u = edge((2 * i) / A - 1) * PI,
            p = edge((2 * j) / B - 1),
            q = edge((2 * k) / C - 1)
        const du = max(abs(u) - (PI - 0.022), 0) / 0.022
        const dp = max(abs(p) - 0.865, 0) / 0.135
        const dq = max(abs(q) - 0.735, 0) / 0.265
        const inset = 1 - 1 / max(1, hypot(du, dp, dq))
        u -= Math.sign(u) * du * 0.022 * inset
        p -= Math.sign(p) * dp * 0.135 * inset
        q -= Math.sign(q) * dq * 0.265 * inset
        const s = 0.5 - 0.5 * cos(u),
            arc = smooth(abs(u), 1.99, PI)
        const width = 1.68 + 4.22 * s * s
        const crown = 10.02 + 2.84 * s * s + 1.4 * arc * p * p - (0.78 + 1.55 * s) * p * p - 0.37 * p ** 6
        const inner = 8.18 + 0.16 * p * p + 0.15 * p ** 8
        const ringR = T.MathUtils.lerp(inner, crown, (q + 1) * 0.5)
        let y = -ringR * cos(u),
            z = width * p * (1 - 0.085 * q * q)
        // Wrap the upper shoulders around two opposing segments of the stone.
        // The seat opens slightly above the girdle, with a narrow equatorial groove.
        const theta = p * 1.39
        const seat = 3.03 + 0.418 * smooth(y, 9, 11.92) - 0.2 * smooth(y, 12.24, 12.72)
        let x = ringR * sin(u) + Math.sign(u) * arc * seat * cos(theta)
        z += (seat * sin(theta) - z) * arc + abs(ringR * sin(u)) * 0.3 * sin(theta) * arc
        // Keep the inner wall cylindrical at the seat.
        y -= arc * (1 - q) * 0.5 * (inner - Math.sqrt(max(0, inner * inner - (seat * cos(theta)) ** 2)))
        const twist = -0.42 * smooth(y, 3, 10) * (1 - smooth(hypot(x, z), 4.1, 10))
        const n = vertices.length / 3
        vertices.push(x * cos(twist) - z * sin(twist), y, z * cos(twist) + x * sin(twist))
        cache.set(id, n)
        return n
    }
    function grid(nx, ny, at, flip) {
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < ny; j++) {
                const a = at(i, j),
                    b = at(i + 1, j),
                    c = at(i + 1, j + 1),
                    d = at(i, j + 1)
                if (flip) faces.push(a, c, b, a, d, c)
                else faces.push(a, b, c, a, c, d)
            }
    }
    for (const end of [0, 1]) {
        grid(A, B, (i, j) => vertex(i, j, end * C), !end)
        grid(A, C, (i, k) => vertex(i, end * B, k), end)
        grid(B, C, (j, k) => vertex(end * A, j, k), !end)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setIndex(faces)
    g.computeVertexNormals()
    return g
}

// Use the same convex cutting planes for the visible facets and optical paths.
// A unit-radius brilliant has eight bezel, eight star, sixteen upper half,
// eight pavilion main and sixteen lower half facets, plus table and girdle.
function brilliant() {
    const planes = []
    function plane(x, y, z, h) {
        const n = v(x, y, z)
        planes.push({n: n.clone().normalize(), h: h / n.length()})
    }
    const bezel = tan(34.5 * rad),
        pavilion = tan(40.8 * rad)
    const table = 0.57,
        rim = 0.035,
        cut = 0.79
    const d = PI / 8,
        breakH = bezel * (1 - cut * cos(d)),
        tableH = bezel * (1 - table)
    const star = (tableH - breakH) / (cut - table * cos(d))
    const upper = breakH / ((1 - cut) * cos(d / 2)),
        lower = (pavilion * (1 - 0.24 * cos(d))) / (0.76 * cos(d / 2))
    plane(0, 1, 0, rim + tableH)
    function radial(count, phase, slope, up, h) {
        for (let i = 0; i < count; i++) {
            const a = ((i + phase) * 2 * PI) / count
            plane(slope * cos(a), up, slope * sin(a), h)
        }
    }
    radial(8, 0, bezel, 1, rim + bezel)
    radial(8, 0.5, star, 1, rim + breakH + star * cut)
    radial(16, 0.5, upper, 1, rim + upper * cos(d / 2))
    radial(8, 0, pavilion, -1, rim + pavilion)
    radial(16, 0.5, lower, -1, rim + lower * cos(d / 2))
    radial(32, 0.5, 1, 0, cos(d / 4))
    const pos = [],
        normals = []
    for (const face of planes) {
        const {n, h} = face
        const x = n
            .clone()
            .cross(abs(n.y) < 0.9 ? v(0, 1, 0) : v(1, 0, 0))
            .normalize()
        const y = n.clone().cross(x)
        let poly = [
            [-2, -2],
            [2, -2],
            [2, 2],
            [-2, 2],
        ].map(([a, b]) => n.clone().multiplyScalar(h).addScaledVector(x, a).addScaledVector(y, b))
        for (const clip of planes) {
            if (face === clip) continue
            const next = []
            for (let j = 0; j < poly.length; j++) {
                const a = poly[j],
                    b = poly[(j + 1) % poly.length]
                const da = clip.n.dot(a) - clip.h,
                    db = clip.n.dot(b) - clip.h
                if (da <= 1e-8) next.push(a)
                if (da > 1e-8 !== db > 1e-8) next.push(a.clone().lerp(b, da / (da - db)))
            }
            poly = next
        }
        for (let j = 2; j < poly.length; j++) {
            const a = poly[0],
                b = poly[j - 1],
                c = poly[j]
            if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() < 1e-14) continue
            for (const pt of [a, b, c]) {
                pos.push(pt.x, pt.y, pt.z)
                normals.push(n.x, n.y, n.z)
            }
        }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    const m = new T.MeshPhysicalMaterial({color: 0x060605, roughness: 0.026, metalness: 0, ior: 2.417})
    m.name = 'Brilliant • optical diamond'
    m.customProgramCacheKey = () => 'solitaire-brilliant-1'
    m.onBeforeCompile = shader => {
        shader.uniforms.diamondPlanes = {value: planes.map(({n, h}) => new T.Vector4(n.x, n.y, n.z, h))}
        const varyings = 'varying mat3 diamondFrame; varying vec3 diamondPos;\n'
        shader.vertexShader =
            varyings +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
            #include <begin_vertex>
            diamondFrame=mat3(modelViewMatrix);
            diamondPos=position;
        `
            )
        shader.fragmentShader =
            varyings +
            shader.fragmentShader
                .replace(
                    'void main() {',
                    `
        uniform vec4 diamondPlanes[${planes.length}];
        vec3 diamondLight(vec3 origin, vec3 ray) {
            vec3 result=vec3(0.);
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
                vec3 world=inverseTransformDirection(ray,viewMatrix);
                result=textureCubeUV(envMap, envMapRotation*world, .045).rgb*envMapIntensity;
            #endif
            #if NUM_RECT_AREA_LIGHTS > 0
                for(int j=0;j<NUM_RECT_AREA_LIGHTS;j++){
                    RectAreaLight light=rectAreaLights[j];
                    vec3 U=light.halfWidth,V=light.halfHeight,N=cross(U,V);
                    float den=dot(ray,N);
                    if(den<=0.) continue;
                    float travel=dot(light.position-origin,N)/den;
                    if(travel<=0.)continue;
                    vec3 relative=origin+ray*travel-light.position;
                    float extent=max(abs(dot(relative,U))/dot(U,U),abs(dot(relative,V))/dot(V,V));
                    result+=light.color*beamAt(j,shadowWorld)*(1.-smoothstep(.93,1.03,extent));
                }
            #endif
            return result;
        }
        vec3 diamondTrace(vec3 incident,vec3 normalIn, float index) {
            vec3 p=diamondPos;
            vec3 ray=normalize(transpose(diamondFrame)*refract(incident,normalIn,1./index));
            for(int bounce=0;bounce<7;bounce++){
                float nearest=10.;
                vec3 surface=vec3(0.);
                for(int k=0;k<${planes.length};k++){
                    vec4 plane=diamondPlanes[k];
                    float den=dot(plane.xyz,ray);
                    if(den>.00001){
                        float distanceToPlane=(plane.w-dot(plane.xyz,p))/den;
                        if(distanceToPlane<nearest){
                            nearest=distanceToPlane;
                            surface=plane.xyz;
                        }
                    }
                }
                p+=ray*max(nearest,0.);
                vec3 outgoing=refract(ray,-surface,index);
                if(dot(outgoing,outgoing)>.5){
                    vec3 origin=-vViewPosition+diamondFrame*(p-diamondPos);
                    float facing=clamp(dot(outgoing,surface),0.,1.);
                    float through=.823*(1.-pow(1.-facing,5.));
                    return through*diamondLight(origin, normalize(diamondFrame*outgoing));
                }
                ray=reflect(ray,surface);
            }
            return vec3(0.);
        }
        void main() {`
                )
                .replace(
                    '#include <opaque_fragment>',
                    `
            vec3 incoming=isOrthographic?vec3(0.,0.,-1.):normalize(-vViewPosition);
            float entry=.828*(1.-pow(1.-clamp(dot(-incoming,normal),0.,1.),5.));
            vec3 brilliantColor=vec3(diamondTrace(incoming,normal,2.409).r,
                                     diamondTrace(incoming,normal,2.417).g,
                                     diamondTrace(incoming,normal,2.431).b);
            outgoingLight+=entry*brilliantColor;
            #include <opaque_fragment>
        `
                )
    }
    const gem = new T.Mesh(g, m)
    gem.name = 'Round brilliant • 6.90 mm'
    gem.position.y = 12.12
    gem.scale.setScalar(3.45)
    gem.rotation.y = 0.17
    return gem
}

export function makeRing() {
    const ring = new T.Group()
    ring.name = 'Solitaire / No. 8'
    const form = new T.Group()
    const gold = new T.MeshStandardMaterial({
        color: new T.Color().setRGB(0.998, 0.592, 0.243),
        metalness: 1,
        roughness: 0.095,
    })
    gold.name = '18K yellow gold • mirror polish'
    const band = new T.Mesh(shank(), gold)
    band.name = 'Bypass tension setting'
    band.receiveShadow = band.castShadow = true
    const gem = brilliant()
    gem.receiveShadow = gem.castShadow = true
    form.add(band, gem)
    form.scale.setScalar(0.001)
    form.rotation.set(33 * rad, -6 * rad, -8 * rad, 'ZYX')
    ring.add(form)
    const bounds = new T.Box3().setFromObject(form, true)
    const center = bounds.getCenter(new T.Vector3())
    form.position.set(-center.x, -bounds.min.y, -center.z)
    return ring
}
