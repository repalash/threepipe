// The Automotive Studio: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {pieces, pi, V} from './forms.js'
import {mergePieces} from './hall-parts.js'
import {surfaces} from './automotive-light.js'
import {gear, hall} from './automotive-room.js'

const mipmapped = {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}
export const automotive = {
    files: 'https://files.threepipe.org/a/44774a2b773c1df9/',
    film: [0.7, 0.518],
    async build({scene, U, u, files}) {
        const numbers = {key: 1, fill: 1, coat: 1, stripL: 1, stripR: 1, bay: 1, high: 4.2, monitor: null, mirror: null, contact: null}
        for (const [k, value] of Object.entries(numbers)) U(k, value)
        for (const k of ['east', 'west']) U(k, V())
        U('silkSize', V(10, 5, 0))
        U('enamel', V(1.48, 0.002, 0.008))
        U('reflectPV', new T.Matrix4())
        const mat = await surfaces(u, files),
            tools = pieces(scene, mat),
            stage = hall(tools)
        Object.assign(stage, await gear(tools, files))
        // The arrangement for a three-quarter view
        scene.getObjectByName('Stowed cable').visible = false
        stage.sky.position.y = u.high.value
        stage.strips.forEach((o, i) => {
            o.position.set(i ? 5.86 : -5.86, 0, -2)
            o.lookAt(0, 0, 0)
            u[i ? 'east' : 'west'].value.copy(o.position)
        })
        stage.cart.position.set(2.66, 0, 5.96)
        stage.tripod.position.set(-2.65, 0, 5.91)
        stage.tripod.rotation.y = Math.atan2(stage.tripod.position.x, stage.tripod.position.z)
        for (const a of stage.hangers) a.position.set(a.userData.x, a.position.y, a.userData.z)
        for (const line of stage.lines) {
            line.position.y = (8.2 + stage.sky.position.y) * 0.5
            line.scale.y = 7.2 - stage.sky.position.y
        }
        mergePieces(scene)
        // The dark below the equipment, from below
        const under = new T.OrthographicCamera(-10, 10, 10, -10, 0.0001, 0.97),
            contact = new T.WebGLRenderTarget(1024, 1024, mipmapped)
        under.position.set(0, 0.006, 0)
        under.up.set(0, 0, 1)
        under.lookAt(0, 2, 0)
        const ink = new T.ShaderMaterial({
            side: T.DoubleSide,
            vertexShader:
                'varying float h;void main(){vec4 p=modelMatrix*vec4(position,1.);h=max(0.,p.y-.009);gl_Position=projectionMatrix*viewMatrix*p;}',
            fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(exp(-h*vec3(42.,9.,2.)),1.);}',
        })
        // Layer 1: what stands on the floor, for its mirror image and its contact shadow
        scene.traverse(o => {
            if (o.isMesh && !['floor', 'disc'].includes(o.name)) o.layers.enable(1)
        })
        under.layers.set(1)
        const mirrorCam = new T.PerspectiveCamera(),
            mirror = new T.WebGLRenderTarget(1024, 576, mipmapped),
            lcd = new T.WebGLRenderTarget(320, 180, mipmapped),
            feed = new T.PerspectiveCamera(25, 16 / 9, 0.15, 78)
        let grounded = false
        return {
            gear: [stage.cart, ...stage.strips, ...scene.children.filter(o => o.name === 'Flight case')],
            camera: stage.tripod,
            lamp: stage.sky.children.filter(o => o.name === 'silk'),
            open: o => ['silk', 'skirt', 'roof'].includes(o.name),
            refresh(gl, shoot, aim) {
                if (!grounded) {
                    scene.overrideMaterial = ink
                    scene.background = new T.Color(0)
                    gl.setRenderTarget(contact)
                    gl.clear()
                    gl.render(scene, under)
                    scene.overrideMaterial = null
                    scene.background = null
                    u.contact.value = contact.texture
                    grounded = true
                }
                feed.position.copy(stage.tripod.position).setY(1.4)
                feed.lookAt(aim.center)
                feed.fov = (2 * Math.atan((aim.half * 0.8) / feed.position.distanceTo(aim.center)) * 180) / pi
                feed.updateProjectionMatrix()
                feed.updateMatrixWorld()
                const shown = [stage.tripod, stage.cart].filter(o => o.visible)
                for (const o of shown) o.visible = false
                u.monitor.value = null
                shoot(feed, lcd)
                for (const o of shown) o.visible = true
                u.monitor.value = lcd.texture
            },
            reflect(camera, shoot) {
                mirrorCam.copy(camera, false)
                mirrorCam.layers.set(1)
                mirrorCam.position.y = 0.006 - camera.position.y
                const d = camera.getWorldDirection(V())
                d.y *= -1
                mirrorCam.lookAt(d.add(mirrorCam.position))
                mirrorCam.updateMatrixWorld()
                u.reflectPV.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse)
                u.mirror.value = null
                shoot(mirrorCam, mirror)
                u.mirror.value = mirror.texture
            },
        }
    },
}
