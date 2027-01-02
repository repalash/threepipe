import {IObject3D, RuntimeGeneratorPlugin, ThreeViewer, Vector3, Vector3Tuple} from 'threepipe'
import {decode, fixtures, start, target, near, far} from '../automatic-landmarks/fixtures.js'
import {photos, scanFolder} from '../automatic-landmarks/photos.js'
import {Landmark, Pose, project} from '../reference-fit/camera-fit.js'
import {alternate, drift} from './alternate.js'
import {rotation, surface, view} from './edges.js'

const assets = 'https://files.threepipe.org/a/e12707b18c3bc708/'
const local = new URL('./', import.meta.url).href
const grammar = new URL('../../generators/dist/', import.meta.url).href
export const labels = ['Windows', 'Roof corner', 'Entrance', 'Hall', 'House', 'Hall · far start',
    'Berlin gallery', 'LACK table', 'Hall · surveyed control', 'Blank reference']

interface Holdout {
    name: string
    reference: Pose
    initial: Pose
    landmarks: Landmark[]
    nominal: Record<string, number>
}

async function fetchFile(url: string) {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Could not load ' + url)
    return response
}
async function picture(url: string) {
    return decode(await (await fetchFile(url)).blob())
}

// Independent, simulated survey of fixed markers around the hall. No fitted recipe values involved.
function surveyControl(pose: Pose) {
    const world: Vector3Tuple[] = []
    for (const x of [-9, 9]) for (const y of [0, 14]) for (const z of [-8, 8]) world.push([x, y, z])
    const pixels = project(world, pose, view)
    return {fov: pose.fov, controls: world.map((p, i) => ({world: p, pixel: pixels[i]}))}
}

function landmarkRms(h: Holdout, pose: Pose, dims: Record<string, number>) {
    const axes = ['width', 'height', 'depth']
    const world = h.landmarks.map(p => p.world.map((v, j) => v * dims[axes[j]] / h.nominal[axes[j]]) as Vector3Tuple)
    const pixels = project(world, pose, view)
    return Math.sqrt(h.landmarks.reduce((sum, {pixel: [x, y]}, j) =>
        sum + (pixels[j][0] - x) ** 2 + (pixels[j][1] - y) ** 2, 0) / pixels.length)
}

export function experiments(viewer: ThreeViewer) {
    const {render} = fixtures(viewer)
    const generators = viewer.getPlugin(RuntimeGeneratorPlugin)!
    generators.trustedUrls.push(local)
    const objects = new Map<string, IObject3D>()
    return async(index: number, depth: boolean, progress: (s: string) => void) => {
        const photo = photos[index]
        const house = index === 4, control = index === 8, blank = index === 9
        const holdout: Holdout | undefined = index === 6 || index === 7 ?
            (await (await fetchFile(assets + 'holdouts.json')).json())[index - 6] : undefined
        const key = photo ? 'wing' : holdout ? holdout.name : house ? 'house' : control || blank ? 'control' : 'hall'
        const url = photo || holdout ? local + key + '.js' : grammar + (house ? 'model-grammar-house.js' : 'model-grammar-parametric-hall.js')
        const params = house ? {show: 'sketch', WallH: 2.8, RoofH: 3.1} : key === 'hall' ? {width: 19, depth: 15} : {}
        for (const [k, obj] of objects) obj.visible = k === key
        if (!objects.has(key)) {
            const object = await viewer.import<IObject3D>(url, {fileExtension: 'tpgen', forceImport: true, params})
            if (!object) throw new Error('Generator import failed')
            objects.set(key, object)
            viewer.scene.addObject(object, {addToRoot: true})
        }
        const object = objects.get(key)!
        const truth = photo?.pose ?? holdout?.reference ?? target(house)
        const initial = holdout?.initial ?? start(truth, !!photo, index === 5 ? 3 : 1)
        const names = photo || holdout ? ['width', 'depth', 'height'] : house ? ['WallH', 'RoofH'] : ['width', 'depth']
        const id = index === 5 ? 3 : index
        const image = blank ? new ImageData(640, 480) : control ? {...view, data: surface(await render(truth), near, far).gray} :
            await picture(photo ? scanFolder + photo.file : assets + (holdout ? key + '.jpg' : id + 't.png'))
        const relativeDepth = depth && index < 6 ? await picture(assets + id + 'd.png') : undefined
        const before = performance.now()
        const {result, history, begin, current, points, ambiguous} = await alternate({
            generators, object, names, capture: render, initial, image, relativeDepth, near, far, progress,
            survey: control ? surveyControl(truth) : undefined,
        })
        // The reference pose and annotations enter only here for scoring the completed run.
        const diagnostics = history.map(row => {
            const p = row.candidate
            return {...row, degrees: rotation(p).angleTo(rotation(truth)) * 180 / Math.PI,
                metres: new Vector3(...p.position).distanceTo(new Vector3(...truth.position)),
                drift: drift(points, p, truth), cornerRms: holdout && landmarkRms(holdout, p, row.params),
                nominalRms: holdout && landmarkRms(holdout, p, holdout.nominal)}
        })
        const report = {label: labels[index], depth: !!relativeDepth, approximate: !!photo || !!holdout, ambiguous,
            result, diagnostics, ms: performance.now() - before}
        return {report, begin, current, image}
    }
}
