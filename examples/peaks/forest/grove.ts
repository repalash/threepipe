import {getUrlQueryParam, ThreeViewer} from 'threepipe'
import {pickTier} from '../render/quality.js'

// GLBs are authored in metres, with a 160 mm truck. See the generator and budgets beside each set.
const folders = {truck: 'a8cb50d804657225', hero: 'c3b908c6ba12e885', flora: '2483ef1ab3dfce26'}

export function groveAsset(viewer: ThreeViewer, set: keyof typeof folders, name: string) {
    const tier = pickTier(viewer)
    const override = getUrlQueryParam('groveLod')
    const lod = override === '0' || override === '1' || override === '2' ? Number(override) :
        tier === 'ultra' ? 0 : tier === 'low' && set !== 'truck' && !name.startsWith('log-') ? 2 : 1
    return `https://files.threepipe.org/a/${folders[set]}/${name}-${set === 'hero' ? 'lod' : 'LOD'}${lod}.glb`
}
