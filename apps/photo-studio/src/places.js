// The walk-in studios: whole rooms to photograph in. A lighting has one as `place`. The room has its own renderer (studios/render.js), which
// draws it into one linear picture with depth; the product is drawn into that same picture, so both get the same contact shading, glow and film
// curve. Lamp 1 is the sun of the room, and the product is lit by the room too: the environment `place:<id>` is what one sees from its stand.
import * as T from 'threepipe'

const v = (...a) => new T.Vector3(...a)
/** Of every room so far: the plinth in the middle of a floor of 9 by 12 metres, and how close to the back wall a photo is taken */
const hall = {
    stand: [4.5, 0.856, 2.7],
    top: 0.4,
    room: 2.2,
    ground: 0,
    low: [0, 0, 0],
    high: [9, 4.8, 12],
    front: 0.95,
    cut: 3.2,
    plan: 3.4,
    walk: [0.42, 0.13, 3.3, 50, 0.12],
}
export const places = {
    // `files`: its textures, light data and picture. `load`: its room, when it is opened (studios/)
    // `stand`: the middle of the plinth's top, in metres. `floor`: the ground for a product too large for it, its height or a place. `room`: how large one can be
    // `key`: the first lamp, which is the sun or the main lamp of the room: [angle, elevation, distance, width, height, EV, colour]
    // `ground`: what the lamps and the camera stand on. `low`, `high`: the corners of the room. `front`: how close to the back wall a photo is taken. `cut`: the height of its plan, which shows
    // `plan` metres around the product; `walk`: how one first stands in the set view:
    // the angle around the product and above it, metres from it, the field of view, and the height looked at, above the ground of the product
    // `light`: where that light comes from in the room, when the lamp is there; `power`: what it drives
    loft: {
        ...hall,
        name: 'Daylight Loft',
        short: 'Daylight loft',
        files: 'https://files.threepipe.org/a/31391826294e1e85/',
        load: async () => (await import('./studios/loft.js')).loft,
        floor: 0.006,
        key: ['Afternoon sun', -68.6942, 17, 3.4, 0.8, 0.8, 5, '#ffd8ab'],
        light: [-68.6942, 17],
        power: 'daylight',
    },
    white: {
        ...hall,
        name: 'White Cyclorama',
        short: 'White cyclorama',
        files: 'https://files.threepipe.org/a/0f53e03d9d118844/',
        load: async () => (await import('./studios/stages.js')).white,
        floor: 0.006,
        key: ['Overhead softbox', 0, 78.3, 6, 6.6, 4.4, -1.7, '#ffffff'],
        light: [-68.7, 60.6],
        power: 'overhead',
        bg: '#eeeeec',
    },
    black: {
        ...hall,
        name: 'Black Stage',
        short: 'Black stage',
        files: 'https://files.threepipe.org/a/f8568b331d1497f1/',
        load: async () => (await import('./studios/stages.js')).black,
        floor: 0.006,
        key: ['Overhead softbox', 0, 78.3, 6, 6.6, 4.4, -1.7, '#fff1e0'],
        light: [-68.7, 60.6],
        power: 'overhead',
        bg: '#17171a',
    },
    atelier: {
        ...hall,
        name: 'Jewellery Atelier',
        short: 'Jewellery atelier',
        files: 'https://files.threepipe.org/a/663e7c50a34b8ec5/',
        load: async () => (await import('./studios/atelier.js')).atelier,
        stand: [1.8, 0.8822, 0.48],
        top: 0.2,
        floor: [1.8, 0.8702, 0.6],
        room: 0.5,
        ground: 0.87,
        high: [3.6, 2.65, 3.4],
        front: 0.345,
        cut: 1.34,
        plan: 1.1,
        walk: [0.5, 0.42, 1, 50, 0.08],
        key: ['Side panel', 90, 30, 1.3, 2.5, 2.1, -2.7, '#ffe5c8'],
        light: [90, 30],
        power: 'key',
        bg: '#2a2320',
    },
    automotive: {
        ...hall,
        name: 'Automotive Studio',
        short: 'Automotive studio',
        files: 'https://files.threepipe.org/a/44774a2b773c1df9/',
        load: async () => (await import('./studios/automotive.js')).automotive,
        stand: [0, 0.0067, 0],
        top: 0,
        floor: 0.0067,
        room: 5.2,
        low: [-11.6, 0, -9.4],
        high: [11.6, 8, 11.6],
        front: -7.4,
        cut: 3.9,
        plan: 8,
        walk: [-0.5, 0.14, 6.4, 60, 0.7],
        key: ['Overhead silk', 0, 88, 2.4, 6.7, 3.4, -1.2, '#fff8f2'],
        light: [0, 88],
        power: 'key',
        bg: '#8f8a84',
    },
    apartment: {
        ...hall,
        name: 'Luxury Apartment',
        short: 'Apartment',
        files: 'https://files.threepipe.org/a/79ed2964e48c8745/',
        load: async () => (await import('./studios/apartment.js')).apartment,
        stand: [-0.181, 0.372, 0.101],
        top: 0.36,
        floor: [0, 0.0235, 0],
        room: 1.5,
        low: [-4.2, 0, -3.5],
        high: [4.1, 3.15, 3.5],
        front: -3.2,
        cut: 2.3,
        plan: 2.7,
        walk: [0.25, 0.14, 2.7, 62, 0.35],
        key: ['Arc lamp', -55.3, 50.7, 3, 0.47, 0.47, 1.5, '#ffb474'],
        light: [-55.3, 50.7],
        power: 'key',
        bg: '#3a2a22',
    },
    warehouse: {
        ...hall,
        name: 'Creative Warehouse',
        short: 'Warehouse',
        files: 'https://files.threepipe.org/a/65194a03721d9d4a/',
        load: async () => (await import('./studios/warehouse.js')).warehouse,
        stand: [0, 0.883, 0],
        top: 0.55,
        floor: 0.005,
        room: 1.9,
        low: [-6.8, 0, -7.7],
        high: [6.7, 5.1, 7.7],
        front: -1.5,
        cut: 3,
        plan: 4.2,
        walk: [0.3, 0.1, 5, 55, 0.25],
        key: ['Sun from the windows', -71.14862915855083, 23.71979339839476, 3.4, 0.8, 0.8, 4.3, '#fff3df'],
        light: [-71.14862915855083, 23.71979339839476],
        power: 'key',
        bg: '#d8486a',
    },
    rooftop: {
        ...hall,
        name: 'Rooftop',
        short: 'Rooftop',
        files: 'https://files.threepipe.org/a/f6dd21bb7e998795/',
        load: async () => (await import('./studios/rooftop.js')).rooftop,
        stand: [0, 0.48, 0],
        top: 0.7,
        floor: 0.002,
        room: 2,
        low: [-8.5, 0, -9.5],
        high: [8.5, 7, 9.5],
        front: -9.3,
        cut: 3,
        plan: 5,
        walk: [0.35, 0.1, 4.6, 58, 0.4],
        key: ['Sun', 161.11986246766224, 11.503368932353021, 3.4, 0.8, 0.8, 4.4, '#ff8a37'],
        light: [161.11986246766224, 11.503368932353021],
        night: true, // the sun can set
        power: 'key',
        bg: '#b98a6a',
    },
    villa: {
        ...hall,
        name: 'Mediterranean Villa',
        short: 'Seaside villa',
        files: 'https://files.threepipe.org/a/52b55c7b8f06efcf/',
        load: async () => (await import('./studios/villa.js')).villa,
        floor: 0.002,
        key: ['Sun over the sea', 167.8, 17, 3.4, 0.8, 0.8, 3.7, '#ffebd9'],
        light: [167.8, 17],
        power: 'overhead',
        front: 0.35,
        bg: '#d8cfc2',
    },
}
export const placeIDs = Object.keys(places)
export const placePicture = id => places[id].files + 'picture.webp'
/** The place of this lighting, as the environment it needs */
export const placeRoom = id => 'place:' + id

/** One length of a product of `d` metres, in metres of the room: its real size, as far as the room has space for it */
export const unitIn = (id, d) => Math.min(d, places[id].room)

/** A studio for this renderer. The photo and the set view have one each. */
export async function openPlace(id, gl, samples = 4) {
    const spot = places[id],
        config = {...(await spot.load()), files: spot.files},
        {create} = await (config.build ? import('./studios/hall.js') : import('./studios/render.js')),
        studio = await create(gl, config, samples),
        {scene: room, subject, u} = studio
    subject.clear()
    subject.visible = false
    if (studio.camera) studio.camera.visible = false // the camera is the person's
    const noon = {power: u[spot.power].value, tint: u.sunTint.value.clone(), lamp: new T.Color(spot.key[7])}
    const eye = new T.PerspectiveCamera(), // the camera in metres of the room
        seen = new T.PerspectiveCamera(), // a camera of the room in metres of the product: the same picture, the same depths
        behind = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, depthBuffer: false}),
        origin = v(),
        drawing = new T.Vector2()
    // Glass shows what is behind it. For the product that is the picture of the room, which its own scene does not have
    const picture = image =>
        new T.ShaderMaterial({
            uniforms: {image: {value: image}},
            depthTest: false,
            depthWrite: false,
            vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
            fragmentShader: 'varying vec2 v;uniform sampler2D image;void main(){gl_FragColor=vec4(texture2D(image,v).rgb,1.);}',
        })
    const view = new T.Mesh(new T.PlaneGeometry(2, 2), picture(behind.texture))
    view.frustumCulled = false
    view.renderOrder = -1000
    const copy = new T.FullScreenQuad(picture(null))
    const seenFrom = [] // where each lamp was when its shadows were drawn
    let scale = 1,
        unit = 1,
        glass = false,
        reached = 1,
        cast = [1, 1, 1],
        turn = 0,
        sun = '',
        others = '',
        stood = '',
        products
    studio.aim.draw = (camera, rt) => {
        if (!products) return
        seen.copy(camera, false)
        seen.position.sub(origin).divideScalar(scale)
        seen.layers.set(0) // a mirror looks at a layer of its own
        seen.near = camera.near / scale
        seen.far = camera.far / scale
        seen.updateProjectionMatrix()
        seen.updateMatrixWorld()
        const clears = gl.autoClear,
            back = products.background
        gl.autoClear = false
        products.background = null // a colour there would clear the room
        if (glass) {
            if (behind.width !== rt.width || behind.height !== rt.height) behind.setSize(rt.width, rt.height)
            copy.material.uniforms.image.value = rt.texture
            gl.setRenderTarget(behind)
            copy.render(gl)
            products.add(view)
        }
        gl.setRenderTarget(rt)
        gl.render(products, seen)
        view.removeFromParent()
        products.background = back
        gl.autoClear = clears
    }
    /** The plan of the room: from far above, without what hangs below the ceiling */
    function fromAbove(camera) {
        const height = 60,
            tall = camera.top * scale
        eye.copy(new T.PerspectiveCamera(), false)
        eye.up.copy(camera.up)
        eye.position.copy(camera.position).multiplyScalar(scale).add(origin).setY(height)
        eye.quaternion.copy(camera.quaternion)
        eye.fov = T.MathUtils.radToDeg(2 * Math.atan(tall / (height - origin.y)))
        eye.aspect = camera.right / camera.top
        eye.near = height - spot.cut
        eye.far = height + spot.high[1] + 1
    }
    const boxes = new Map(studio.gear.map(o => [o, new T.Box3().setFromObject(o)]))
    /** The equipment between the camera and the product */
    function inTheWay() {
        const product = origin.clone().add(v(0, unit / 2, 0)),
            sight = new T.Ray(eye.position.clone(), product.clone().sub(eye.position).normalize()),
            far = eye.position.distanceTo(product) - unit * 0.5,
            at = v()
        return studio.gear.filter(o => {
            const box = boxes.get(o).clone().expandByScalar(unit * 0.3)
            return o.visible && (box.containsPoint(eye.position) || (sight.intersectBox(box, at) && at.distanceTo(eye.position) < far))
        })
    }
    const withSubject = fn => {
        subject.visible = true
        fn()
        subject.visible = false
        reached = studio.sunSeen(unit)
        cast = studio.cast()
    }
    return {
        id,
        studio,
        /** The floor of the room, as the product has it */
        get floorY() {
            return (spot.ground - origin.y) / scale
        },
        /** The plinth or the floor below the product, in metres of the product: [width, height] */
        get stand() {
            return [origin.y > 0.1 ? 0.46 : spot.high[0] - spot.low[0], Math.max(origin.y, 0.05)].map(size => size / scale)
        },
        /** How much of the room the plan shows, and from where one sees it first, in metres of the product */
        get plan() {
            return spot.plan / scale
        },
        get walk() {
            const [around, above, far, fov, height] = spot.walk
            return [around, above, far / scale, fov, height / scale]
        },
        /** About how far the walls are from the product, in its metres */
        get far() {
            return (spot.stand[2] - spot.front + 0.4) / scale
        },
        /** Metres of the room in one of the product's */
        get scale() {
            return scale
        },
        /** Keeps a camera inside the walls */
        keepInside(p) {
            const at = p.multiplyScalar(scale).add(origin)
            for (const [i, axis] of ['x', 'y', 'z'].entries()) at[axis] = T.MathUtils.clamp(at[axis], spot.low[i] + 0.12, spot.high[i] - 0.3)
            return at.sub(origin).divideScalar(scale)
        },
        /**
         * A camera of the photo stays in the room, in front of the paper. It comes closer on its line of sight, with a wider lens: the product
         * keeps its place and its size in the picture.
         */
        keepCamera(camera, center) {
            const at = v().copy(camera.position).multiplyScalar(scale).add(origin),
                ahead = camera.getWorldDirection(v()),
                far = v().copy(center).sub(camera.position).dot(ahead) * scale
            const low = [spot.low[0] + 0.15, spot.low[1] + 0.04, spot.front],
                high = [spot.high[0] - 0.15, spot.high[1] - 0.25, spot.high[2] - 0.15]
            let step = 0
            for (const [i, axis] of ['x', 'y', 'z'].entries()) {
                const over = at[axis] < low[i] ? low[i] - at[axis] : at[axis] > high[i] ? high[i] - at[axis] : 0
                if (over && over * ahead[axis] > 0) step = Math.max(step, over / ahead[axis])
            }
            step = Math.min(step, far - unit * 0.75)
            if (step <= 0) return
            camera.position.addScaledVector(ahead, step / scale)
            camera.fov = T.MathUtils.radToDeg(2 * Math.atan((Math.tan(T.MathUtils.degToRad(camera.fov) / 2) * far) / (far - step)))
            camera.updateProjectionMatrix()
            camera.updateMatrixWorld()
        },
        /** How much of the sun reaches the product, 0 to 1 */
        get reached() {
            return reached
        },
        /** The colour of the sun at its height, red, green and blue, as a share of what the first lamp begins with */
        get cast() {
            return cast
        },
        /**
         * Puts the product on its stand, and the sun where the first lamp is. `settled`: also what takes longer, the new surroundings.
         * Answers with `{moved}`, when the light in the room is another one.
         */
        sync(scene, root, d, lamps, solo, pose, center, changed) {
            products = scene
            unit = unitIn(id, d)
            const small = unit <= spot.top,
                where = unit + '/' + d
            let shadow = false
            const elsewhere = where !== stood // a product that only turns changes its shadow, and nothing it sees
            if (changed || elsewhere) {
                stood = where
                shadow = true
                scale = unit / d
                origin.fromArray(spot.stand)
                if (!small) typeof spot.floor === 'number' ? (origin.y = spot.floor) : origin.fromArray(spot.floor)
                if (u.plinth.value !== +small) sun = '' // the shadows of the room are others without it
                u.plinth.value = +small
                for (const o of studio.plinth) o.visible = small
                this.setProduct(root)
                const {softbox} = config
                if (softbox) {
                    u.lampSize.value[7].set(...softbox.size)
                    studio.lampShadows(7, v(...softbox.at), v(0, -1, 0))
                }
                studio.aimProduct(origin.clone().add(v(0, unit / 2, 0)), unit, origin.y)
            }
            // The other lamps light the room as well
            let n = 0,
                lit = ''
            for (const [i, l] of lamps.entries()) {
                if (!i || n > 6 || !(solo < 0 ? l.on : solo === i)) continue
                const {pos, aim} = pose(l, d, center)
                u.lampAt.value[n].copy(pos).multiplyScalar(scale).add(origin)
                u.lampTo.value[n].copy(aim).sub(pos).normalize()
                const light = new T.Color(l.color),
                    power = (19 * 2 ** l.ev * l.w * l.h * unit * unit) / Math.PI
                u.lampTint.value[n].set(light.r, light.g, light.b).multiplyScalar(power)
                u.lampSize.value[n].set(l.w, l.h).multiplyScalar(unit)
                const place = [u.lampAt, u.lampTo].map(({value}) => value[n].toArray()).join()
                if (shadow || seenFrom[n] !== place) studio.lampShadows(n, u.lampAt.value[n], u.lampTo.value[n])
                seenFrom[n] = place
                lit += [place, u.lampTint.value[n].toArray(), u.lampSize.value[n].toArray()].join()
                n++
            }
            u.lamps.value = n
            const relit = lit !== others
            others = lit
            const l = lamps[0],
                on = solo < 0 ? l.on : !solo,
                now = [l.angle, l.elevation, l.ev, l.color, on].join()
            if (now === sun) {
                if (shadow) withSubject(studio.productShadow)
                return {moved: elsewhere || relit}
            }
            sun = now
            const [, angle, elevation, , , , ev] = spot.key,
                a = T.MathUtils.degToRad(spot.light[0] + l.angle - angle),
                high = spot.light[1] + l.elevation - elevation,
                // outside it gets dark below the horizon: three degrees for one of the lamp, whose slider ends at -8
                b = T.MathUtils.degToRad(T.MathUtils.clamp(spot.night && high < 0 ? 3 * high : high, spot.night ? -30 : 2, 89))
            u.L.value.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
            u[spot.power].value = on ? noon.power * 2 ** (l.ev - ev) : 0
            const tint = new T.Color(l.color)
            for (const c of ['r', 'g', 'b']) u.sunTint.value[c] = noon.tint[c] * (tint[c] / noon.lamp[c])
            withSubject(studio.refresh)
            return {moved: true}
        },
        /** The meshes of the product once more, for the shadows of the sun in the room */
        setProduct(root) {
            const into = new T.Matrix4().makeScale(scale, scale, scale).setPosition(origin),
                each = new T.Matrix4()
            glass = false
            subject.clear()
            const add = (geometry, matrix) => {
                const o = new T.Mesh(geometry)
                o.matrixAutoUpdate = false
                o.matrix.multiplyMatrices(into, matrix)
                subject.add(o)
            }
            root.updateMatrixWorld(true)
            root.traverseVisible(o => {
                const materials = o.isMesh ? [].concat(o.material).filter(m => m.visible !== false) : []
                if (!materials.length) return
                glass ||= materials.some(m => m.transmission > 0)
                if (!o.isInstancedMesh) return add(o.geometry, o.matrixWorld)
                for (let i = 0; i < o.count; i++) {
                    o.getMatrixAt(i, each)
                    add(o.geometry, each.premultiply(o.matrixWorld))
                }
            })
        },
        /** The photo: the room with the product in it, on film. `free`: without equipment between the camera and the product. */
        paint(scene, camera, exposure = 1, free = false) {
            this.expose(scene, camera, null, free)
            studio.develop(eye, exposure)
        },
        /** Another picture of this room, as light, on the same film: a path traced one. It needs mipmaps, for the glow. */
        develop: (light, exposure) => studio.develop(eye, exposure, light),
        /** The picture before the film, as light; `copyTo`: also there */
        expose(scene, camera, copyTo, free) {
            const {width, height} = gl.getDrawingBufferSize(drawing)
            products = scene
            if (camera.isOrthographicCamera) fromAbove(camera)
            else {
                eye.copy(camera, false)
                eye.position.multiplyScalar(scale).add(origin)
                eye.near = T.MathUtils.clamp(camera.position.length() * scale * 0.1, 0.002, 0.025)
                eye.far = config.far ?? 120
            }
            eye.updateProjectionMatrix()
            eye.updateMatrixWorld()
            // A photo for a file is made of many, each a fraction of a pixel beside the last (smooth.js): that is its smoothing
            turn = camera.view?.enabled ? turn + 1 : 0
            const picture = studio.expose(eye, width, height, turn, free ? inTheWay() : [])
            if (!copyTo) return
            copy.material.uniforms.image.value = picture.texture
            gl.setRenderTarget(copyTo)
            copy.render(gl)
            gl.setRenderTarget(null)
        },
        /** What the product sees of the room, as an environment map */
        surroundings: () => ({width: 512, height: 256, data: studio.surroundings(origin.clone().add(v(0, Math.max(0.03, unit / 2), 0)))}),
        warm: () => gl.compileAsync(room, eye),
    }
}
/** The lighting of each studio: its first lamp. The room itself is the fill. */
export function makePlaces(panel, rig, settings, last) {
    for (const [id, {name, bg = '#d9ccb8', key}] of Object.entries(places)) {
        const sun = {...panel(...key), kind: 'spot', pattern: 0, cone: 60, feather: 0.1, shift: 0, roll: 0}
        rig(name, bg, 1, [key[4] > 1 ? {...panel(...key), kind: 'silk'} : sun], 0, 0, 'paper', 0.5, 0)
        Object.assign(settings.get(last()), {place: id, room: placeRoom(id)})
    }
}
