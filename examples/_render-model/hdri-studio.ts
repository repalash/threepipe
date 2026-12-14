// The studio of an HDRI preview: the place the HDRI shows, and how it lights things standing in it.
//
// - The ground is the HDRI projected onto a floor at the height it was shot from (HDRiGroundPlugin for the background),
//   and a floor mesh that catches shadows: its colour is the projected HDRI divided by the light an open floor gets
//   from the sky, so in full light it shows the HDRI as it is, and where something blocks the sky it darkens.
// - The shadows are the HDRI's own: EnvShadowsPlugin (threepipe-webgi #45) samples its directions by brightness and
//   shadows the environment light of every opaque material, so a sun casts a crisp shadow and an overcast sky a soft one.
// - The reference objects (layouts): three spheres as a film set records a light (chrome: the whole environment;
//   white and 18% grey: where the light comes from, how soft, what colour), or Jesus Sandoval's ball in chrome on the
//   studio white stand of the material previews, with a grey sphere beside it.
// - Measured from the HDRI (measureHdri): its sun, the sun's share of the light, the dynamic range and the colour
//   temperature. The environment is turned so the sun lights the objects from the side.
//
// The scene is in metres: spheres of 15 cm, the camera's capture height 1.7 m.
import {
    CircleGeometry,
    Color,
    DataTexture,
    NeutralToneMapping,
    DataUtils,
    LinearMipmapLinearFilter,
    NearestFilter,
    RepeatWrapping,
    SRGBColorSpace,
    HDRiGroundPlugin,
    MaterialExtension,
    Mesh,
    Object3D,
    PhysicalMaterial,
    SphereGeometry,
    ThreeViewer,
    TonemapPlugin,
    Vector3,
} from 'threepipe'
import {applyStandFinish, ballParts, boundsOf, findSweep, studioQuality} from './studio.js'

export type HdriLayout = 'spheres' | 'four' | 'polyhaven' | 'ball' | 'hero'
/** the ground: the HDRI projected (catching shadows), or a neutral checker floor */
export type HdriGround = 'projected' | 'checker'

export interface HdriStudioOptions {
    layout?: HdriLayout
    /** where the sun is put, in degrees around from the camera (default 110: from the side, a little behind) */
    sunAngle?: number
    /** the height the HDRI was shot from, in metres (default 1.7) */
    captureHeight?: number
    /** Jesus Sandoval's ball (studio version), loaded, for the `ball` layout */
    ball?: any
    /** a loaded model standing on the floor at its own size (metres), for the `hero` layout */
    hero?: any
    ground?: HdriGround
}

/** What an HDRI's pixels say about its light */
export interface HdriMeasure {
    /** the brightest direction above the horizon, in the HDRI's own frame (degrees; azimuth as three.js's equirect u) */
    sun: {azimuth: number, elevation: number}
    /** the share of all the light (solid-angle weighted luminance) within 5 degrees of the sun: ~0 overcast, 0.5+ hard sun */
    sunShare: number
    logAverage: number
    peak: number
    /** peak over log-average, in stops */
    dynamicRange: number
    /** correlated colour temperature of the whole light, kelvin (McCamy) */
    kelvin: number
    /** cosine-weighted mean radiance of the upper half (linear RGB): the light an open, upward floor gets, divided by pi */
    floorLight: [number, number, number]
}

export interface HdriStudio {
    measure: HdriMeasure
    objects: Object3D
    floor: Mesh
    dispose(): void
}

function reader(image: any) {
    const data = image.data, stride = data.length / (image.width * image.height)
    const f = data instanceof Uint16Array ? DataUtils.fromHalfFloat : (x: number) => x
    return (i: number, out: number[]) => { const k = i * stride; out[0] = f(data[k]); out[1] = f(data[k + 1]); out[2] = f(data[k + 2]); return out }
}

/** The direction of pixel i of an equirect image as three.js maps it (u = atan(z, x) / 2pi + 0.5, row 0 at the top) */
function pixelDirection(i: number, width: number, height: number, out: Vector3) {
    const x = (i % width + 0.5) / width, y = 1 - (Math.floor(i / width) + 0.5) / height
    const phi = Math.PI * (x * 2 - 1), theta = Math.PI * 0.5 * (y * 2 - 1)
    return out.set(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi))
}

/** Measures an HDRI (an equirect DataTexture with its pixels on the CPU). */
export function measureHdri(texture: any): HdriMeasure {
    const image = texture?.image
    if (!image?.data) throw new Error('the HDRI has no pixel data to measure')
    const {width, height} = image, rgb = [0, 0, 0]
    // pixels by their place in the picture (row 0 at the top): an .hdr's data is top-down (flipY true), an .exr's
    // bottom-up (flipY false)
    const readRaw = reader(image), bottomUp = texture.flipY === false
    const read = (i: number, out: number[]) => readRaw(bottomUp ? (height - 1 - Math.floor(i / width)) * width + i % width : i, out)
    const lum = new Float32Array(width * height)
    let peak = -1, peakI = 0, total = 0, logSum = 0, weightSum = 0, r = 0, g = 0, b = 0
    const floor = [0, 0, 0]
    let floorW = 0
    for (let y = 0; y < height; y++) {
        const lat = (0.5 - (y + 0.5) / height) * Math.PI, w = Math.cos(lat) // solid angle of the row
        for (let x = 0; x < width; x++) {
            const i = y * width + x
            read(i, rgb)
            const l = Math.max(0, 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2])
            lum[i] = l
            total += l * w; logSum += Math.log(1e-4 + l) * w; weightSum += w
            r += rgb[0] * w; g += rgb[1] * w; b += rgb[2] * w
            if (lat > 0) { // upper half, weighted by the cosine to the up normal (sin of the latitude)
                const c = w * Math.sin(lat)
                floor[0] += rgb[0] * c; floor[1] += rgb[1] * c; floor[2] += rgb[2] * c; floorW += c
                if (l > peak) { peak = l; peakI = i }
            }
        }
    }
    const sunDir = pixelDirection(peakI, width, height, new Vector3()), d = new Vector3(), cone = Math.cos(5 * Math.PI / 180)
    let sunLight = 0
    for (let y = 0; y < height; y++) {
        const w = Math.cos((0.5 - (y + 0.5) / height) * Math.PI)
        for (let x = 0; x < width; x++) { const i = y * width + x; if (pixelDirection(i, width, height, d).dot(sunDir) > cone) sunLight += lum[i] * w }
    }
    const logAverage = Math.exp(logSum / weightSum)
    const u = (peakI % width + 0.5) / width, v = 1 - (Math.floor(peakI / width) + 0.5) / height
    return {
        sun: {azimuth: (u - 0.5) * 360, elevation: (v - 0.5) * 180},
        sunShare: total > 0 ? sunLight / total : 0,
        logAverage, peak, dynamicRange: Math.log2(Math.max(peak, 1e-6) / logAverage),
        kelvin: mcCamyKelvin(r, g, b),
        floorLight: [floor[0] / floorW, floor[1] / floorW, floor[2] / floorW],
    }
}

/**
 * Correlated colour temperature of a linear sRGB colour: CIE XYZ (sRGB D65 matrix), chromaticity, then McCamy's cubic
 * (C. S. McCamy, Color Research & Application 17, 1992): n = (x - 0.3320) / (0.1858 - y),
 * CCT = 449 n^3 + 3525 n^2 + 6823.3 n + 5520.33.
 */
export function mcCamyKelvin(r: number, g: number, b: number) {
    const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b
    const Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
    const Z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b
    const s = X + Y + Z
    if (s <= 0) return 0
    const x = X / s, y = Y / s, n = (x - 0.3320) / (0.1858 - y)
    return 449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33
}

/**
 * The floor that catches the HDRI's shadows: its diffuse colour is the HDRI seen through the floor point from the
 * capture point (the same projection as HDRiGroundPlugin's background), divided by the floor's open-sky light, so its
 * diffuse response (colour x the environment light) gives back the HDRI where nothing blocks the sky.
 */
function floorCatcher(env: any, floorLight: [number, number, number], tripodHeight: number, rotation: () => number): MaterialExtension {
    const uniforms = {
        floorEnv: {value: env},
        floorLightInv: {value: new Vector3(1 / Math.max(1e-6, floorLight[0]), 1 / Math.max(1e-6, floorLight[1]), 1 / Math.max(1e-6, floorLight[2]))},
        floorTripod: {value: tripodHeight},
        floorRotation: {value: 0},
    }
    return {
        isCompatible: () => true,
        computeCacheKey: () => 'hdriFloorCatcher',
        extraUniforms: uniforms as any,
        onObjectRender: () => { uniforms.floorRotation.value = rotation() },
        // declarations through the extension's snippets (they go into every shader the extension extends: the
        // G-buffer variants of the material have their own main()), literal constants (three's are not in all of them)
        parsVertexSnippet: 'varying vec3 vFloorWorld;',
        parsFragmentSnippet: 'varying vec3 vFloorWorld;\nuniform sampler2D floorEnv;\nuniform vec3 floorLightInv;\nuniform float floorTripod;\nuniform float floorRotation;',
        shaderExtender(shader) {
            shader.vertexShader = shader.vertexShader
                .replace('#include <fog_vertex>', '#include <fog_vertex>\nvFloorWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <map_fragment>', `#include <map_fragment>
{
    // as HDRiGroundPlugin's projection: the direction from the capture point (x 0, z 0, at the tripod height)
    vec3 fd = normalize(vFloorWorld - vec3(0.0, floorTripod, 0.0));
    // the environment's turn (three.js looks it up with the rotation's inverse)
    float fc = cos(-floorRotation), fs = sin(-floorRotation);
    fd = vec3(fc * fd.x + fs * fd.z, fd.y, -fs * fd.x + fc * fd.z);
    vec2 fuv = vec2(atan(fd.z, fd.x) * 0.15915494309 + 0.5, asin(clamp(fd.y, -1.0, 1.0)) * 0.31830988618 + 0.5);
    diffuseColor.rgb = texture2D(floorEnv, fuv).rgb * floorLightInv;
}`)
        },
    }
}

/**
 * Sets up the HDRI studio. The HDRI must be the scene's environment and background, with its pixels on the CPU (an
 * equirect DataTexture), HDRiGroundPlugin added before it was set, and EnvShadowsPlugin added (else no shadows).
 */
export function setupHdriStudio(viewer: ThreeViewer, o: HdriStudioOptions = {}): HdriStudio {
    const env: any = viewer.scene.environment
    if (!env?.image?.data) throw new Error('setupHdriStudio: the scene has no HDRI with pixel data')
    const measure = measureHdri(env)
    const tripod = o.captureHeight ?? 1.7

    // the reference objects, on the floor at y 0
    const objects = new Object3D()
    objects.name = 'HDRI references'
    const chrome = new PhysicalMaterial({name: 'Chrome', color: new Color(0xffffff), metalness: 1, roughness: 0})
    const white = new PhysicalMaterial({name: 'White', color: new Color(0xd9d9d9), metalness: 0, roughness: 0.85})
    const grey = new PhysicalMaterial({name: 'Grey 18%', color: new Color(0x767676), metalness: 0, roughness: 0.85})
    const sphere = (m: PhysicalMaterial, x: number, r = 0.15) => {
        const s = new Mesh(new SphereGeometry(r, 128, 64), m)
        s.position.set(x, r, 0)
        s.castShadow = s.receiveShadow = true
        objects.add(s)
        return s
    }
    if (o.layout === 'hero' && o.hero) {
        const hero = o.hero
        hero.traverse((m: any) => { if (m.isMesh) m.castShadow = m.receiveShadow = true })
        hero.updateMatrixWorld(true)
        const box = boundsOf([hero])
        hero.position.y -= box.min.y
        hero.position.x -= (box.min.x + box.max.x) / 2
        hero.position.z -= (box.min.z + box.max.z) / 2
        objects.add(hero)
    } else if (o.layout === 'polyhaven') {
        // as Poly Haven's thumbnails: clear glass, white, chrome and glossy light blue, 30 cm, three radii apart
        const glass = new PhysicalMaterial({name: 'Glass', color: new Color(0xffffff), metalness: 0, roughness: 0, transmission: 1, thickness: 0.3, ior: 1.5})
        const white2 = new PhysicalMaterial({name: 'White', color: new Color(0xe6e6e6), metalness: 0, roughness: 0.45})
        const blue = new PhysicalMaterial({name: 'Light blue', color: new Color(0x55c3d8), metalness: 0, roughness: 0.3})
        sphere(glass, -0.675); sphere(white2, -0.225); sphere(chrome, 0.225); sphere(blue, 0.675)
    } else if (o.layout === 'four') {
        // four references: chrome, white, 18% grey and clear glass
        const glass = new PhysicalMaterial({name: 'Glass', color: new Color(0xffffff), metalness: 0, roughness: 0, transmission: 1, thickness: 0.3, ior: 1.5})
        sphere(chrome, -0.6); sphere(white, -0.2); sphere(grey, 0.2); sphere(glass, 0.6)
    } else if (o.layout === 'ball' && o.ball) {
        // the ball at its own size (the file is in metres), its sphere in chrome, on the floor; a grey sphere beside it
        const ball = o.ball
        // the studio sweep (4 m) goes out of the scene, not only hidden: hidden, it still counts in the bounds the camera frames
        findSweep(ball)?.removeFromParent()
        const stand = {body: new PhysicalMaterial({name: 'Stand body'}), metal: new PhysicalMaterial({name: 'Stand rings'}), rubber: new PhysicalMaterial({name: 'Stand plate'})}
        applyStandFinish(stand, 'studio-white')
        const finishOf: Record<string, PhysicalMaterial> = {Stand_Body: stand.body, Stand_Ring: stand.metal, Stand_Cap: stand.metal, Stand_Plate: stand.rubber, Surface: chrome}
        ball.traverse((m: any) => {
            if (!m.isMesh) return
            if (/cloth|colou?r[ _]?chart/i.test(m.name)) { m.visible = false; return }
            const finish = finishOf[m.material?.name]
            if (finish) m.material = finish
            m.castShadow = m.receiveShadow = true
        })
        ball.updateMatrixWorld(true)
        const box = boundsOf(ballParts(ball))
        ball.position.y -= box.min.y
        ball.position.x -= (box.min.x + box.max.x) / 2 + 0.2
        ball.position.z -= (box.min.z + box.max.z) / 2
        objects.add(ball)
        sphere(grey, 0.45, 0.12)
    } else {
        sphere(chrome, -0.4)
        sphere(white, 0)
        sphere(grey, 0.4)
    }
    viewer.scene.addObject(objects)

    // the sun from the side: turn the environment and the background together so its sun stands sunAngle degrees round
    // from the camera, which looks along -z from +z (the default view direction of frameHdri)
    const target = (o.sunAngle ?? 110) * Math.PI / 180
    const phi = measure.sun.azimuth * Math.PI / 180, theta = measure.sun.elevation * Math.PI / 180
    const sunEnv = new Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi))
    const rot = target - Math.atan2(sunEnv.x, sunEnv.z)
    viewer.scene.environmentRotation.set(0, rot, 0)
    viewer.scene.backgroundRotation.set(0, rot, 0)

    // the ground: the background projected (HDRiGroundPlugin), and the floor that catches shadows over it; or a neutral
    // checker floor (the spheres alone, the place shown elsewhere)
    const projection = viewer.getPlugin(HDRiGroundPlugin)
    const checker = o.ground === 'checker'
    // EnvShadowsPlugin (#45) fits its shadow maps around every opaque mesh: a floor of tens of metres would leave a 30 cm
    // sphere's shadow a texel wide. Smaller floors: the checker one 12 m (2 cm a texel; the camera sees no edge); past the projected
    // one (6 m) the background projection goes on, the same image
    const radius = checker ? 12 : 6
    if (projection && checker) projection.enabled = false
    else if (projection) {
        projection.originPosition.set(0, 0, 0) // its projection is from (0, tripod, 0); keep the floor at the origin
        projection.tripodHeight = tripod
        projection.worldRadius = 40
        projection.enabled = true
    }
    const floorMaterial = new PhysicalMaterial({name: checker ? 'Checker floor' : 'Floor (shadow catcher)', color: new Color(0xffffff), roughness: checker ? 0.85 : 1, metalness: 0, specularIntensity: checker ? 0.3 : 0})
    if (checker) {
        // squares of two greys: 10 cm and darker for the Poly Haven layout, else 20 cm mid greys
        const ph = o.layout === 'polyhaven', [g0, g1] = ph ? [112, 126] : [110, 142], square = ph ? 0.1 : 0.2
        const tex = new DataTexture(new Uint8Array([g0, g0, g0, 255, g1, g1, g1, 255, g1, g1, g1, 255, g0, g0, g0, 255]), 2, 2)
        tex.magFilter = NearestFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true
        // a 2 x 2 texel tile is two 20 cm squares across
        tex.wrapS = tex.wrapT = RepeatWrapping; tex.repeat.set(radius / square, radius / square); tex.colorSpace = SRGBColorSpace; tex.needsUpdate = true
        floorMaterial.map = tex
    } else floorMaterial.registerMaterialExtensions([floorCatcher(env, measure.floorLight, tripod, () => viewer.scene.environmentRotation.y)])
    const floor = new Mesh(new CircleGeometry(radius, 256).rotateX(-Math.PI / 2), floorMaterial)
    floor.name = 'HDRI floor'
    floor.receiveShadow = true
    viewer.scene.addObject(floor)

    const tonemap = viewer.getPlugin(TonemapPlugin)
    // Khronos PBR Neutral, as the material previews: colours as they are (ACES washes a sunset out)
    if (tonemap) { tonemap.tonemapBackground = true; tonemap.toneMapping = NeutralToneMapping as any }
    studioQuality(viewer)
    viewer.setDirty()
    return {
        measure, objects, floor,
        dispose() {
            objects.removeFromParent()
            floor.removeFromParent()
            floor.geometry.dispose(); floorMaterial.dispose()
        },
    }
}

/**
 * The camera of Poly Haven's thumbnails' sphere strip: a long lens (12 degrees tall) looking down 16 degrees at the row,
 * which fills the frame's width.
 */
export function framePolyHaven(viewer: ThreeViewer, rowWidth = 1.95, pitch = 16, fov = 12) {
    viewer.scene.updateMatrixWorld(true)
    const camera = viewer.scene.mainCamera as any
    camera.fov = fov
    camera.updateProjectionMatrix?.()
    const hfov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * (camera.aspect ?? 4))
    const distance = (rowWidth / 2) / Math.tan(hfov / 2)
    const target = new Vector3(0, 0.15, 0), up = pitch * Math.PI / 180
    camera.position.set(0, target.y + Math.sin(up) * distance, Math.cos(up) * distance)
    camera.target.copy(target)
    camera.setDirty()
}

/**
 * The camera on the references, at about eye height, from +z: `fill` is how much of the frame's width they take (the
 * HDRI is the subject: around half), `height` the camera's height in metres.
 */
export async function frameHdri(viewer: ThreeViewer, studio: HdriStudio, fill = 0.5, height = 0.9) {
    viewer.scene.updateMatrixWorld(true)
    const box = boundsOf([studio.objects]), center = box.getCenter(new Vector3()), size = box.getSize(new Vector3())
    const camera = viewer.scene.mainCamera as any
    camera.updateProjectionMatrix?.()
    // the distance at which the references' width is `fill` of the frame's width
    const halfWidth = Math.tan((camera.fov ?? 50) * Math.PI / 360) * (camera.aspect ?? 1)
    const distance = (size.x / 2) / (fill * halfWidth) + size.z / 2
    camera.position.set(center.x, height, center.z + distance)
    camera.target.set(center.x, center.y, center.z)
    camera.setDirty()
}
