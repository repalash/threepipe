import {finish} from './materials.js'
import * as T from 'threepipe'
const v = (...n) => new T.Vector3(...n)
// All architecture is in units of one working subject span. Batch the fixed
// hardware by material so detail doesn't add a draw call per fastener.
function builder(parent) {
    const solids = [],
        drape = [],
        tubes = [],
        glows = [],
        up = v(0, 1, 0)
    const box = (x, y, z, w, h, d, c, angle = 0, lit = false) =>
        (lit ? glows : [0x19191d, 0x17171b, 0x242227, 0x19171a].includes(c) ? drape : solids).push([
            v(x, y, z),
            new T.Quaternion().setFromAxisAngle(up, angle),
            v(w, h, d),
            c,
        ])
    const pipe = (a, b, r, c) => {
        const d = b.clone().sub(a),
            size = v(r, d.length(), r)
        tubes.push([a.clone().lerp(b, 0.5), new T.Quaternion().setFromUnitVectors(up, d.normalize()), size, c])
    }
    function flush() {
        for (const [pieces, geo, mat] of [
            [drape, new T.BoxGeometry(), new T.MeshStandardMaterial({roughness: 0.95})],
            [solids, new T.BoxGeometry(), new T.MeshStandardMaterial({metalness: 0.35, roughness: 0.5})],
            [tubes, new T.CylinderGeometry(1, 1, 1, 12), new T.MeshStandardMaterial({metalness: 0.78, roughness: 0.31})],
            [glows, new T.BoxGeometry(), new T.MeshBasicMaterial({toneMapped: false})],
        ]) {
            if (!pieces.length) continue
            const m = new T.InstancedMesh(geo, mat, pieces.length)
            pieces.forEach(([p, q, s, c], i) => {
                m.setMatrixAt(i, new T.Matrix4().compose(p, q, s))
                m.setColorAt(i, new T.Color(c))
            })
            if (pieces === drape) finish(mat, 'curtain', 1.6)
            if (pieces === solids) finish(mat, 'enamel', 2, 'local', 0.42)
            if (pieces === tubes) finish(m.material, 'aluminium', 1.65)
            m.receiveShadow = true
            parent.add(m)
        }
    }
    return {box, pipe, flush}
}
const black = 0x151517,
    steel = 0x686462,
    chrome = 0xb2a798
export function soundstage(parent) {
    const {box, pipe, flush} = builder(parent)
    // Blackout curtains, pilasters and access doors on the walls of the bay.
    for (const i of [-1, 1]) {
        box(i * 4.35, 1.63, 0, 0.06, 3.27, 11, 0x19191d)
        box(0, 1.63, i * 5.2, 8.76, 3.27, 0.06, 0x17171b)
        for (let j = -4; j <= 4; j++) {
            const z = j * 1.06
            box(4.23 * i, 1.6, z, 0.14, 3.2, 0.09, 0x363435)
            box(i * 4.18, 0.06, z, 0.22, 0.12, 0.18, steel)
            box(i * 4.17, 0.62, z, 0.06, 0.105, 0.38, black)
            box(i * 4.13, 0.62, z, 0.026, 0.031, 0.33, 0xffdcb1, 0, true)
            box(i * 4.13, 0.577, z, 0.026, 0.012, 0.33, 0xe08242, 0, true)
            for (let n = 0; n < 10; n++)
                box(i * (4.29 - 0.014 * Math.sin(n * 2)), 1.58, z + 0.105 * n, 0.045, 3.16, 0.054, n % 2 ? 0x242227 : 0x19171a, 0.24)
            box(j * 0.945, 1.62, 5.1 * i, 0.082, 3.26, 0.11, 0x363335)
            for (const y of [0.08, 1.78, 2.98]) box(i * 4.12, y, z, 0.09, 0.046, 1.1, steel)
            if (j % 2 === 0) {
                box(j * 0.945, 1.29, 5.015 * i, 0.46, 0.13, 0.07, black)
                box(j * 0.945, 1.29, 4.973 * i, 0.41, 0.046, 0.01, 0xffd3a0, 0, true)
            }
        }
        for (const z of [-2.6, -0.1, 2.4]) {
            for (let j = 0; j < 3; j++) pipe(v(i * (3.8 + j * 0.09), 2.65, z), v(i * (3.8 + j * 0.09), 2.65, z + 2.5), 0.028, steel)
            box(i * 3.55, 2.64, z, 0.54, 0.056, 0.16, black)
            box(i * 3.55, 2.609, z, 0.51, 0.012, 0.142, 0xffe5c7, 0, true)
        }
        // Road cases on locking castors.
        const cases = new T.Group()
        parent.add(cases)
        cases.scale.setScalar(0.46)
        cases.position.set(i * 0.68, 0.002, -0.66)
        {
            const {box, pipe, flush} = builder(cases)
            for (let j = 0; j < 4; j++) {
                const x = i * (3.6 + (j % 2) * 0.46),
                    z = -1.65 + Math.floor(j / 2) * 0.68,
                    h = 0.32 + 0.08 * (j % 2)
                box(x, h * 0.5 + 0.046, z, 0.41, h, 0.54, 0x191a1e)
                for (const a of [-1, 1])
                    for (const b of [-1, 1]) {
                        box(x + 0.203 * a, h * 0.5 + 0.046, z + 0.269 * b, 0.015, h, 0.016, chrome)
                        pipe(v(x + 0.16 * a - 0.012, 0.023, z + 0.22 * b), v(x + 0.16 * a + 0.012, 0.023, z + 0.22 * b), 0.023, black)
                        for (const y of [0.049, h * 0.78 + 0.046, h + 0.046])
                            box(x + 0.203 * a, y, z + 0.269 * b, 0.028, 0.028, 0.028, chrome)
                    }
                for (const y of [0.049, h * 0.78 + 0.046, h + 0.046])
                    for (const a of [-1, 1]) {
                        box(x + 0.205 * a, y, z, 0.01, 0.01, 0.54, chrome)
                        box(x, y, z + 0.27 * a, 0.41, 0.01, 0.01, chrome)
                    }
                for (const a of [-1, 1]) box(x + 0.117 * a, h * 0.78 + 0.04, z + 0.274, 0.033, 0.062, 0.008, steel)
                box(x, h * 0.45 + 0.046, z + 0.274, 0.124, 0.065, 0.016, steel)
                box(x, h * 0.45 + 0.046, z + 0.283, 0.09, 0.033, 0.01, black)
            }
            flush()
        }
    }
    box(0, 3.4, 0, 9, 0.05, 11, 0x151418)
    for (let x = -4; x <= 4; x++) box(x, 3.29, 0, 0.062, 0.18, 10.5, steel)
    flush()
}
// Reflected geometry from the working view only. Mip filtering gives the
// polished concrete a broader lobe than the lacquered jewelry table.
export function polishedFloor(gl, world, mesh) {
    const target = new T.WebGLRenderTarget(768, 512, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter})
    const mirror = new T.PerspectiveCamera(),
        matrix = new T.Matrix4()
    // From below, the nearest surface is the contact surface, even for nonconvex subjects.
    const footprint = new T.WebGLRenderTarget(512, 512, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter})
    const down = new T.OrthographicCamera()
    const u = {
        contact: {value: footprint.texture},
        refl: {value: target.texture},
        mirrorMatrix: {value: matrix},
        meter: {value: 1},
        strength: {value: 0},
        industrial: {value: 0},
    }
    const depth = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {meter: u.meter},
        vertexShader: `
 varying float height;
 uniform float meter;
 void main(){
   vec4 p=vec4(position,1.);
   #ifdef USE_INSTANCING
     p=instanceMatrix*p;
   #endif
   p=modelMatrix*p;
   height=p.y/meter;
   gl_Position=projectionMatrix*viewMatrix*p;
 }`,
        fragmentShader: `
 varying float height;
 void main(){
   gl_FragColor=vec4(exp(-height*92.),exp(-height*23.),exp(-height*7.),1.);
 }`,
    })
    mesh.material.onBeforeCompile = s => {
        Object.assign(s.uniforms, u)
        s.vertexShader =
            'varying vec3 studioPoint;\n' +
            s.vertexShader.replace(
                '#include <project_vertex>',
                '#include <project_vertex>\nstudioPoint=(modelMatrix*vec4(transformed,1.)).xyz;'
            )
        s.fragmentShader =
            `varying vec3 studioPoint;
    uniform sampler2D refl,contact;
    uniform mat4 mirrorMatrix;
    uniform float strength,meter,industrial;
    ` +
            s.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
       vec2 st=studioPoint.xz/meter;
       vec4 projected=mirrorMatrix*vec4(studioPoint,1.);
       vec2 uv=projected.xy/projected.w*.5+.5;
       float g=clamp(.5+relief,.05,.95);
       vec2 seam=abs(fract(st*.74+.5+vec2(.23,.18))-.5);
       float joint=1.-smoothstep(.0004,.0017+fwidth(st.x),min(seam.x,seam.y));
       float wear=industrial*(.26*relief-joint*.26);
       float fade=mix(1.,.44+.56*exp(-.43*dot(st,st)),industrial);
       outgoingLight*=fade*mix(vec3(1.),vec3(1.,.91,.82),industrial);
       if(industrial>.5){
          float across=dot(st,vec2(.70,-.714));
          float strip=abs(abs(across)-1.21);
          float splash=exp(-.73*dot(st,st)-13.*strip*strip);
          outgoingLight+=vec3(1.,.68,.43)*(.26*splash+.094*exp(-2.6*abs(studioPoint.y/meter-.1)));
       }
       float vertical=1.-smoothstep(.001,.07,studioPoint.y/meter);
       vec3 r=textureLod(refl,uv+vec2(0.,(g-.5)*.009*industrial),0.2+industrial*2.6+g).rgb;
       outgoingLight=outgoingLight*(1.+wear*vertical)+r*strength*vertical*(1.+wear)*sqrt(fade);
       if(industrial<.5 && strength>0.)outgoingLight=vec3(.014,.011,.009)+r*.13;
       vec2 foot=st/2.8+.5;
       if(strength>0.&&all(lessThan(abs(foot-.5),vec2(.499)))){
          float occ=0.;
          for(int j=0;j<8;j++){
             vec2 ray=vec2(sin(float(j)*2.4),cos(float(j)*2.4));
             occ+=textureLod(contact,foot+ray*.003,1.2).x*.62;
             occ+=textureLod(contact,foot+ray*.009,2.6).y*.44;
             occ+=textureLod(contact,foot+ray*.022,4.1).z*.48;
          }
          outgoingLight*=1.-min(.935,occ*.125)*vertical;
       }
       #include <opaque_fragment>`
            )
    }
    return function (eye, look, d, level, hide, enabled) {
        u.meter.value = d
        u.strength.value = enabled ? (level === 2 ? 0.54 : 0.29) : 0
        u.industrial.value = level === 2 ? 1 : 0
        if (!enabled) return
        mirror.copy(eye)
        mirror.position.y *= -1
        mirror.up.set(0, -1, 0)
        mirror.lookAt(look.x, -look.y, look.z)
        mirror.updateMatrixWorld()
        matrix.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
        const hidden = [mesh, ...hide].filter(m => m.visible)
        hidden.forEach(m => (m.visible = false))
        down.position.set(0, -0.003 * d, 0)
        down.up.set(0, 0, 1)
        down.lookAt(0, 0, 0)
        Object.assign(down, {left: -1.4 * d, right: 1.4 * d, bottom: -1.4 * d, top: 1.4 * d, near: 0.001 * d, far: 1.42 * d})
        down.updateProjectionMatrix()
        const stage = mesh.parent
        stage.visible = false
        world.overrideMaterial = depth
        const saved = gl.shadowMap.autoUpdate
        gl.shadowMap.autoUpdate = false
        gl.setRenderTarget(footprint)
        gl.render(world, down)
        stage.visible = true
        world.overrideMaterial = null
        gl.setRenderTarget(target)
        gl.render(world, mirror)
        gl.setRenderTarget(null)
        gl.shadowMap.autoUpdate = saved
        hidden.forEach(m => (m.visible = true))
    }
}

// The return wall is a cutaway. It disappears when viewed from behind.
export function prepRoom() {
    const wall = new T.Group(),
        {box, pipe, flush} = builder(wall)
    const charcoal = 0x212125,
        frame = 0x454449
    box(0, 5, -6.52, 36, 10, 0.09, 0x15151a)
    for (let i = -9; i <= 9; i++) {
        box(i * 1.9, 5, -6.39, 0.085, 10, 0.14, frame)
        for (let j = 0; j < 15; j++) box(i * 1.9 + j * 0.126, 5, -6.4, 0.095, 10, 0.063, 0x1c1b1f, 0.47)
    }
    for (const side of [-1, 1]) {
        for (const y of [0.1, 1.25, 5.6, 5.83]) {
            box(8 * side, y, -6.23, 16, 0.1, 0.15, black)
            pipe(v(0, y + 0.06, -6.13), v(16 * side, y + 0.06, -6.13), 0.017, steel)
        }
        // Low storage and a warm fluorescent task light in a channel.
        const x = side * 6
        box(x, 0.87, -5.35, 4.56, 1.74, 1.42, black)
        box(x, 1.77, -5.35, 4.7, 0.09, 1.55, 0x786353)
        for (let bay = -1; bay <= 1; bay++) {
            for (let k = 0; k < 4; k++) {
                const y = 0.34 + 0.39 * k,
                    px = x + 1.51 * bay
                box(px, y, -4.609, 1.465, 0.36, 0.04, bay === 0 ? charcoal : 0x7e5035)
                box(px, y + 0.117, -4.56, 1.27, 0.04, 0.079, frame)
                box(px - 0.49, y - 0.017, -4.574, 0.195, 0.072, 0.042, k === 2 ? 0x955329 : 0x73716e)
            }
        }
        box(x, 3.78, -5.8, 4.82, 0.21, 0.74, black)
        box(x, 3.686, -5.46, 4.42, 0.053, 0.065, 0xffd8aa, 0, true)
        for (const ax of [-1, 1]) pipe(v(x + ax * 2, 3.84, -5.52), v(x + ax * 2, 5.62, -6.18), 0.023, steel)
        for (let j = 0; j < 5; j++) {
            const h = 0.55 + (j % 3) * 0.16,
                px = x + side * (0.62 + j * 0.33)
            pipe(v(px, 1.81, -5), v(px, 1.81 + h, -5), 0.139, black)
            for (const y of [0.06, 0.095, h - 0.16, h - 0.068])
                pipe(v(px, 1.81 + y, -5), v(px, 1.837 + y, -5), 0.145, y === 0.095 ? steel : frame)
        }
        // Upright seamless paper stock, with exposed cardboard cores.
        for (let j = 0; j < 4; j++) {
            const px = side * (8.83 + j * 0.46),
                h = 4.48 - (j % 3) * 0.54
            pipe(v(px, 0.01, -5.53), v(px, h, -5.53), 0.199, [0x665e53, 0x837e76, 0x403a36, 0x28292d][j])
            pipe(v(px, h, -5.53), v(px, h + 0.093, -5.53), 0.117, 0x6e4f3b)
        }
        for (const z of [-4.36, -4.26]) pipe(v(3.68 * side, 0.06, z), v(3.68 * side, 1.83, z), 0.025, steel)
        for (const h of [1.96, 2.27]) {
            box(side * 5.31, h, -5.25, 1.7, 0.28, 0.93, 0x302e30)
            box(side * 5.31, h - 0.004, -4.772, 1.73, 0.027, 0.029, steel)
            for (const n of [-1, 1]) box(side * 5.31 + n * 0.63, h, -4.74, 0.09, 0.132, 0.043, chrome)
        }
    }
    flush()
    // Localized task lighting, baked analytically into the instanced surfaces.
    for (const mesh of wall.children)
        if (mesh.material.isMeshStandardMaterial) {
            mesh.material.onBeforeCompile = shader => {
                shader.vertexShader =
                    'varying vec3 localRoom;\n' +
                    shader.vertexShader.replace(
                        '#include <project_vertex>',
                        '#include <project_vertex>\nlocalRoom=(instanceMatrix*vec4(transformed,1.)).xyz;'
                    )
                shader.fragmentShader =
                    'varying vec3 localRoom;\n' +
                    shader.fragmentShader.replace(
                        '#include <opaque_fragment>',
                        `
          vec3 delta=vec3(max(abs(abs(localRoom.x)-6.)-1.7,0.),localRoom.y-3.64,localRoom.z+5.46);
          float down=1.-smoothstep(-.32,.1,delta.y);
          float light=down*exp(-dot(delta,delta)*.56);
          outgoingLight=outgoingLight*.54+diffuseColor.rgb*vec3(1.,.68,.41)*light*2.8;
          #include <opaque_fragment>`
                    )
            }
            mesh.material.customProgramCacheKey = () => 'studio-task-light'
            if (mesh.geometry.type === 'BoxGeometry') finish(mesh.material, 'walnut', 0.52, 'local', 0.69)
        }
    return wall
}
