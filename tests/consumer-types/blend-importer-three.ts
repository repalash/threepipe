// A plain three.js project (only `three` and `@types/three`, no threepipe) using the blend importer's `/three` entry.
// Type-checked by scripts/check-consumer-types.mjs (`npm run test:types`) with skipLibCheck off, against the oldest
// and a current @types/three, so its declarations must not reach threepipe or three types newer than the entry supports.
import {BlendLoader} from '@threepipe/plugin-blend-importer/three'
import {Group, LoadingManager} from 'three'

const loader = new BlendLoader(new LoadingManager())
loader.evaluationMode = 'render'
loader.lightUnits = 'blender'
loader.maxTextureSize = 2048
loader.loadAsync('model.blend').then(({scene, blend}) => {
    const root: Group = scene
    console.log(root.children.length, blend.thumbnail?.width)
})
