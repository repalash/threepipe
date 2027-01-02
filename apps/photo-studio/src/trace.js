import {resolve} from './sources.js'
import * as T from 'threepipe'
import {StudioPathTracer} from './path-tracer.js'
import {surfaceImage, swatches} from './materials.js'

// Fold a 2 x 2 tile into one texture. The tracer packs all maps into a single
// repeat-wrapped array, so it cannot use individual mirrored wrap modes.
function stockMap(id, amount) {
    const image = surfaceImage(id)
    if (!image || !amount) return null
    const c = document.createElement('canvas'),
        n = 512
    c.width = c.height = 2 * n
    const ctx = c.getContext('2d')
    for (let x = 0; x < 2; x++)
        for (let y = 0; y < 2; y++) {
            ctx.setTransform(x ? -1 : 1, 0, 0, y ? -1 : 1, 2 * x * n, 2 * y * n)
            ctx.drawImage(image, 0, 0, n, n)
        }
    const rgba = ctx.getImageData(0, 0, c.width, c.height),
        pixels = rgba.data
    const [, avg, contrast] = swatches[id]
    for (let i = 0; i < pixels.length; i += 4)
        for (let k = 0; k < 3; k++) {
            const ratio = pixels[i + k] / (255 * avg[k])
            pixels[i + k] = 64 * (1 + amount * (T.MathUtils.clamp(1 + (ratio * ratio - 1) * contrast, 0.09, 3.4) - 1))
        }
    ctx.putImageData(rgba, 0, 0)
    const map = new T.CanvasTexture(c)
    map.wrapS = map.wrapT = T.RepeatWrapping
    return map
}
function sweep(camera, rig) {
    const id = !rig.surface || rig.surface === 'auto' ? 'paper' : rig.surface
    const map = stockMap(id, rig.textureAmount ?? 0.76),
        color = new T.Color(rig.bg)
    const repeat = (swatches[id]?.[4] || 1) / (rig.textureScale || 1)
    const geo = new T.PlaneGeometry(30, 1, 1, 50),
        {position, uv} = geo.attributes
    const back = camera.position.clone().setY(0).normalize().negate()
    const right = new T.Vector3(-back.z, 0, back.x)
    for (let i = 0; i < position.count; i++) {
        const row = Math.floor(i / 2),
            x = position.getX(i),
            a = (T.MathUtils.clamp((row - 1) / 48, 0, 1) * Math.PI) / 2
        const z = row === 0 ? -15 : 2.6 + Math.sin(a) * 0.9,
            y = row === 50 ? 12 : 0.9 * (1 - Math.cos(a))
        const p = right.clone().multiplyScalar(x).addScaledVector(back, z)
        position.setXYZ(i, p.x, y - 0.0004, p.z)
        uv.setXY(i, (repeat * (p.x + back.x * y) + 0.517) / 2, (repeat * (p.z + back.z * y) + 0.448) / 2)
    }
    // PlaneGeometry starts at its upper left. The deformed rows run away from the camera.
    const ix = geo.index.array
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]
    geo.computeVertexNormals()
    const roughness = T.MathUtils.clamp((swatches[id]?.[3] ?? 0.7) - 0.62 * (rig.sheen ?? 0.1), 0.08, 0.98)
    const material = new T.MeshStandardMaterial({color: color.multiplyScalar(map ? 255 / 64 : 1), roughness, map, side: T.DoubleSide})
    material.matte = true
    return new T.Mesh(geo, material)
}
/** What the glass of the perfume has printed on it (its shader draws it, which the tracer does not run), as a mesh just above the glass. */
export function label({geometry, material}) {
    const {position, normal} = geometry.attributes,
        index = geometry.index.array,
        points = [],
        normals = [],
        uvs = []
    // the same place as in flacon.js, in millimetres
    const at = i => [(position.getX(i) * 1000 - 4) / 36 + 0.5, (position.getY(i) * 1000 - 62) / 9 + 0.5]
    const onLabel = i => position.getZ(i) > 0.01 && at(i).every(x => x > -0.05 && x < 1.05)
    for (let i = 0; i < index.length; i += 3) {
        const corners = [index[i], index[i + 1], index[i + 2]]
        if (!corners.every(onLabel)) continue
        for (const j of corners) {
            const n = [normal.getX(j), normal.getY(j), normal.getZ(j)]
            points.push(position.getX(j) + n[0] * 0.00004, position.getY(j) + n[1] * 0.00004, position.getZ(j) + n[2] * 0.00004)
            normals.push(...n)
            uvs.push(...at(j))
        }
    }
    const geo = new T.BufferGeometry()
    for (const [name, list, size] of [
        ['position', points, 3],
        ['normal', normals, 3],
        ['uv', uvs, 2],
    ])
        geo.setAttribute(name, new T.Float32BufferAttribute(list, size))
    const ink = new T.MeshStandardMaterial({map: material.ink, transparent: true, roughness: 0.5, side: T.DoubleSide})
    ink.color.setRGB(0.011, 0.006, 0.003)
    return new T.Mesh(geo, ink)
}
/** What a pane shows of the world outside, from where the camera stands, as a picture: its shader (sources.js) is not for the tracer */
function viewThrough(renderer, {material, matrixWorld}, eyeAt) {
    const picture = new T.WebGLRenderTarget(512, 512, {depthBuffer: false}),
        quad = new T.FullScreenQuad(
            new T.ShaderMaterial({
                depthTest: false,
                uniforms: {...material.uniforms, pane: {value: matrixWorld}, eyeAt: {value: eyeAt}},
                vertexShader:
                    'varying vec3 wp;uniform mat4 pane;void main(){wp=(pane*vec4(uv-.5,0.,1.)).xyz;gl_Position=vec4(position.xy,0.,1.);}',
                // halved: the picture has values up to 1, and a sky is brighter
                fragmentShader:
                    'uniform vec3 eyeAt;' +
                    material.fragmentShader.replace('cameraPosition', 'eyeAt').replace(')*gain,1.)', ')*gain*.5,1.)'),
            })
        )
    renderer.setRenderTarget(picture)
    quad.render(renderer)
    renderer.setRenderTarget(null)
    const mat = new T.MeshStandardMaterial({
        color: 0,
        roughness: 1,
        emissive: 0xffffff,
        emissiveMap: picture.texture,
        emissiveIntensity: 2,
        side: T.DoubleSide,
    })
    return {plane: new T.PlaneGeometry(1, 1), mat, parts: [picture, quad.material, quad]}
}
/** What the product stands on in a walk-in studio. It shows as it is in the photo, like a backdrop (`matte`). */
function standIn(place, d) {
    const [w, h] = place.stand.map(size => size / d)
    const stand = new T.Mesh(new T.BoxGeometry(w, h, w).translate(0, -h / 2, 0), new T.MeshStandardMaterial({color: 0xa79e92, roughness: 1}))
    stand.material.matte = true
    return stand
}
function sceneFor({scene, root, camera, d, rig, rawRoom, renderer, place}) {
    const shot = new T.Scene(),
        eye = camera.clone(),
        raw = rawRoom()
    /** The camera of the photo, in lengths of the product */
    const follow = () => {
        eye.copy(camera, false)
        eye.position.divideScalar(d)
        eye.near /= d
        eye.far /= d
        eye.updateProjectionMatrix()
    }
    follow()
    shot.background = new T.Color(rig.bg)
    shot.environment = new T.DataTexture(raw.data, raw.width, raw.height, T.RGBAFormat, T.FloatType)
    shot.environment.mapping = T.EquirectangularReflectionMapping
    shot.environment.needsUpdate = true
    shot.environmentIntensity = scene.environmentIntensity
    const floor = sweep(eye, rig)
    const set = scene.children.find(o => o.visible && o.userData.location === rig.lamps[0]?.source && o.userData.location)
    if (!set && !place) shot.add(floor)
    const cache = new Map(),
        made = []
    function physical(src) {
        if (cache.has(src)) return cache.get(src)
        const mat = src.isMeshStandardMaterial
            ? src.clone()
            : new T.MeshStandardMaterial({color: src.color || 0xffffff, map: src.map || null, roughness: 0.53, side: src.side})
        if (src.ink) {
            // 4 cm of it stop the blue and half of the green. With blue left, the cold light of a window turns it olive
            mat.attenuationColor.set(0xffb840)
            mat.attenuationDistance = 0.04 / d
        } else if (src.ior > 2.4 && src.name.includes('diamond')) {
            mat.color.set(0xffffff)
            mat.transmission = 1
            mat.thickness = 0.24
            mat.side = T.DoubleSide
        } else if (Number.isFinite(src.attenuationDistance)) mat.attenuationDistance = src.attenuationDistance / d
        cache.set(src, mat)
        return mat
    }
    const unit = new T.Matrix4().makeScale(1 / d, 1 / d, 1 / d)
    root.updateMatrixWorld(true)
    root.traverseVisible(obj => {
        if (!obj.isMesh || obj.material.visible === false) return
        const mat = Array.isArray(obj.material) ? obj.material.map(physical) : physical(obj.material)
        const mesh = new T.Mesh(obj.geometry, mat)
        const m = unit.clone().multiply(obj.matrixWorld)
        if (obj.isInstancedMesh) {
            const instance = new T.Matrix4()
            for (let i = 0; i < obj.count; i++) {
                obj.getMatrixAt(i, instance)
                const copy = new T.Mesh(obj.geometry, mat)
                copy.matrixAutoUpdate = false
                copy.matrix.multiplyMatrices(m, instance)
                shot.add(copy)
            }
        } else {
            mesh.matrixAutoUpdate = false
            mesh.matrix.copy(m)
            shot.add(mesh)
            if (obj.material.ink) {
                const print = label(obj)
                print.matrixAutoUpdate = false
                print.matrix.copy(m)
                shot.add(print)
                made.push(print.geometry, print.material)
            }
        }
    })
    let j = 0
    for (const light of scene.children.filter(o => o.isRectAreaLight)) {
        const lamp = resolve(rig.lamps[j++])
        if (!light.intensity) continue
        const emitter = new T.RectAreaLight2()
        emitter.position.copy(light.position).divideScalar(d)
        emitter.quaternion.copy(light.quaternion)
        emitter.color.copy(light.color)
        emitter.intensity = light.intensity
        emitter.width = light.width / d
        emitter.height = light.height / d
        emitter.isCircular = ['spot', 'octa'].includes(lamp?.kind)
        emitter.userData.beam = [
            lamp?.pattern || 0,
            Math.tan(((lamp?.cone ?? 68) * Math.PI) / 360),
            lamp?.feather ?? 0.14,
            lamp?.shift || 0,
        ]
        shot.add(emitter)
    }
    const stand = place && standIn(place, d)
    const objects = shot.children.filter(o => o.isMesh && o !== floor).map(m => [m, m.matrix.clone()])
    if (stand) {
        shot.add(stand)
        made.push(stand.geometry, stand.material)
    }
    // Keep the stationary scenery separate from rotating subject meshes: the set, and the lamps and windows that show in the photo without one
    for (const scenery of [set, scene.children.find(o => o.visible && o.name === 'Practical fixtures')]) {
        if (!scenery) continue
        scenery.updateWorldMatrix(true, true)
        scenery.traverseVisible(o => {
            if (!o.isMesh) return
            const m = o.material
            if (!m.visible || (m.transparent && m.isMeshBasicMaterial)) return
            if (m.isShaderMaterial) {
                if (!m.uniforms.field?.value) return
                const {plane, mat, parts} = viewThrough(renderer, o, camera.position)
                const pane = new T.Mesh(plane, mat)
                pane.matrixAutoUpdate = false
                pane.matrix.multiplyMatrices(unit, o.matrixWorld)
                shot.add(pane)
                made.push(plane, mat, ...parts)
                return
            }
            const mat = physical(m)
            if (m.isMeshBasicMaterial && m.map) {
                mat.emissive.copy(m.color)
                mat.emissiveMap = m.map
                mat.emissiveIntensity = 1.5
            } else if (m.isMeshBasicMaterial && (!m.toneMapped || m.vertexColors)) {
                mat.emissive.copy(m.color)
                mat.emissiveIntensity = 2.2
            }
            // beside a set that is off, a lamp is traced like the subject: the picture of the backdrop only reaches as far as the frame
            mat.matte = !!set
            const matrix = unit.clone().multiply(o.matrixWorld)
            if (o.isInstancedMesh) {
                const copy = new T.InstancedMesh(o.geometry, mat, o.count)
                copy.instanceMatrix = o.instanceMatrix
                copy.instanceColor = o.instanceColor
                copy.matrixAutoUpdate = false
                copy.matrix.copy(matrix)
                shot.add(copy)
            } else {
                const copy = new T.Mesh(o.geometry, mat)
                copy.matrixAutoUpdate = false
                copy.matrix.copy(matrix)
                shot.add(copy)
            }
        })
    }
    const initial = eye.position.clone(),
        rotation = eye.quaternion.clone(),
        y = new T.Vector3(0, 1, 0)
    return {
        shot,
        eye,
        set: !!set,
        follow,
        rotate(angle, orbit) {
            if (orbit) {
                eye.position.copy(initial).applyAxisAngle(y, angle)
                eye.quaternion.setFromAxisAngle(y, angle).multiply(rotation)
                floor.rotation.y = angle
            } else {
                const transform = new T.Matrix4().makeRotationY(angle)
                for (const [o, m] of objects) o.matrix.multiplyMatrices(transform, m)
            }
        },
        dispose() {
            floor.material.map?.dispose()
            floor.material.dispose()
            floor.geometry.dispose()
            shot.environment.dispose()
            cache.forEach(mat => mat.dispose())
            made.forEach(it => it.dispose())
        },
    }
}
// Edge-aware filtering works on a perceptual guide. Keep the HDR
// accumulation untouched so the next pass always adds an unbiased sample.
function displayPass() {
    const shader = new T.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        uniforms: {image: {value: null}, denoise: {value: 0}, noise: {value: 0.1}},
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `
    uniform sampler2D image;
    uniform float denoise,noise;
    vec3 colorAt(ivec2 uv){
       vec3 c=max(vec3(0.),texelFetch(image,clamp(uv,ivec2(0),textureSize(image,0)-1),0).rgb);
       #ifdef TONE_MAPPING
       c=toneMapping(c);
       #else
       c=mix(min(c,vec3(500.)),vec3(0.),vec3(isnan(c))); // as light: one endless pixel would be a block in the glow
       #endif
       return sqrt(c);
    }
    void main(){
       ivec2 p=ivec2(gl_FragCoord.xy);
       vec3 original=colorAt(p),c=original;
       if(denoise>0.){
          vec3 average=vec3(0.),second=vec3(0.);
          for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
             vec3 q=colorAt(p+ivec2(i,j));
             average+=q;second+=q*q;
          }
          average/=9.;
          vec3 sigma=sqrt(max(vec3(.00001),second/9.-average*average));
          vec3 center=clamp(original,average-1.35*sigma,average+1.35*sigma);
          float limit=noise*noise;
          vec3 sum=vec3(0.);float weight=0.;
          for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
             vec3 q=colorAt(p+ivec2(i,j)),delta=q-center;
             float w=exp(-.19*float(i*i+j*j)-dot(delta,delta)/(6.*limit));
             sum+=q*w;weight+=w;
          }
          c=mix(original,sum/max(.00001,weight),denoise);
       }
       gl_FragColor=vec4(c*c,1.);
       #include <colorspace_fragment>
    }`,
    })
    const quad = new T.FullScreenQuad(shader)
    let light
    return {
        /** `place`: a walk-in studio, which has a film of its own. It gets the picture as light. */
        show(renderer, target, spp, level, place) {
            shader.uniforms.image.value = target.texture
            shader.uniforms.denoise.value = level
            shader.uniforms.noise.value = Math.min(0.32, 1.05 / Math.sqrt(spp))
            if (place) {
                const {width, height} = target
                if (light?.width !== width || light.height !== height) {
                    light?.dispose()
                    light = new T.WebGLRenderTarget(width, height, {
                        type: T.HalfFloatType,
                        depthBuffer: false,
                        generateMipmaps: true,
                        minFilter: T.LinearMipmapLinearFilter,
                    })
                }
                renderer.setRenderTarget(light)
                quad.render(renderer)
                renderer.setRenderTarget(null)
                place.develop(light.texture, renderer.toneMappingExposure)
                return
            }
            renderer.setRenderTarget(null)
            quad.render(renderer)
        },
        dispose() {
            light?.dispose()
            quad.dispose()
            shader.dispose()
        },
    }
}
export async function trace(input, width, height, samples, bounces, stale, progress) {
    const {renderer, frames = 1, orbit = false, denoise = 0.86} = input,
        gl = renderer.getContext()
    if (!gl.getExtension('EXT_color_buffer_float')) throw Error('Floating point WebGL 2 targets unavailable')
    const data = sceneFor(input),
        display = displayPass()
    const channel = new MessageChannel()
    const step = () =>
        new Promise(resolve => {
            if (!document.hidden && frames === 1) {
                requestAnimationFrame(resolve)
                return
            }
            channel.port1.onmessage = () => resolve()
            channel.port2.postMessage(0)
        })
    let pt, plate
    const takePlate = () => {
        const {scene, camera, root, d} = input
        root.visible = false
        if (input.place) input.place.expose(scene, camera, plate, true)
        else {
            renderer.setRenderTarget(plate)
            renderer.render(scene, camera)
        }
        renderer.setRenderTarget(null)
        root.visible = true
        if (input.place) input.place.expose(scene, camera, null, true) // the film (develop) asks how deep the product is
        pt.setPlate(plate.texture, data.eye, data.set, input.place ? input.place.far / d : 0)
    }
    try {
        renderer.setSize(width, height, false)
        pt = new StudioPathTracer(renderer)
        plate = new T.WebGLRenderTarget(width, height, {type: T.HalfFloatType})
        Object.assign(pt, {
            renderToCanvas: false,
            rasterizeScene: false,
            renderDelay: 0,
            minSamples: 1,
            fadeDuration: 0,
            bounces,
            transmissiveBounces: 12,
            filterGlossyFactor: 0.35,
            dynamicLowRes: false,
        })
        pt.tiles.set(Math.ceil(width / 720), Math.ceil(height / 720))
        pt.textureSize.setScalar(Math.min(width, height) < 512 ? 512 : 1024)
        for (let frame = 0; frame < frames && !stale(); frame++) {
            if (frame) {
                data.rotate((2 * Math.PI * frame) / frames, orbit)
                input.pose(frame / frames) // the shadow turns with the subject
                if (input.place) data.follow() // the walls of the room can hold the camera back, each time by another step
                renderer.setSize(width, height, false)
            }
            takePlate()
            pt.setScene(data.shot, data.eye)
            const start = performance.now()
            let count = 0
            while (!stale() && count < samples) {
                pt.renderSample()
                if (gl.isContextLost()) throw Error('WebGL context lost')
                if (pt.isCompiling && performance.now() - start > 90000) throw Error('Shader compilation timed out')
                if (Math.floor(pt.samples) > count) {
                    count = Math.floor(pt.samples)
                    const show = count === samples || (frames === 1 && (count < 5 || count % 4 === 0))
                    if (show) display.show(renderer, pt.target, count, denoise, input.place)
                    progress(count, frame, show)
                }
                if (count < samples) {
                    if (pt.isCompiling) await new Promise(resolve => setTimeout(resolve, 50))
                    else await step()
                }
            }
            if (!stale() && input.onFrame) {
                await input.onFrame(frame)
                await step()
            }
        }
    } finally {
        channel.port1.close()
        channel.port2.close()
        pt?.dispose()
        plate?.dispose()
        display.dispose()
        data.dispose()
        renderer.setRenderTarget(null)
    }
}
