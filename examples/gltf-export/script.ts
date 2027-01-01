import {_testFinish, _testStart, downloadBlob, IObject3D, LoadingScreenPlugin, ThreeViewer} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({renderScale: 'auto', canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true})

async function init() {
    viewer.addPluginSync(new LoadingScreenPlugin({preset: 'Cardboard'}))

    // Note: see asset-exporter-plugin, glb-export examples as well

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const helmet = await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
        autoCenter: true,
        autoScale: true,
    })
    if (!helmet) {
        console.error('Unable to load model')
        return
    }
    const mesh = helmet.getObjectByName('node_damagedHelmet_-6514')!

    createExampleCard(viewer, {
        description: 'Exports the helmet mesh to glTF with the images embedded, or only the root object with the URL of its file, which a loader uses to load the model again.',
        actions: [
            {type: 'button', label: 'Download Helmet Object GLTF', icon: 'file-code', value: async() => {
                const blob = await viewer.export(mesh, {
                    exportExt: 'gltf',
                    embedUrlImages: true, // embed images in glb even when url is available.
                })
                if (!blob) {
                    alert('Unable to export helmet object')
                    return
                }
                downloadBlob(blob, 'helmet.' + blob.ext)

                const gltfJSON = await blob.text()
                console.log(JSON.parse(gltfJSON))
                console.log('JSON Size', gltfJSON.length)
            }},
            {type: 'button', label: 'Download GLTF (RootPath Reference)', icon: 'file-code', value: async() => {
                helmet._sChildren = [] // set the serializable children to empty, so only the root object is exported, along with url that can be used to reload the object.
                helmet.userData.rootPathRefresh = true
                const blob = await viewer.export(helmet, { // note that we are using the `helmet` (parent) object here, and not the `mesh`.
                    exportExt: 'gltf',
                })
                delete helmet._sChildren
                if (!blob) {
                    alert('Unable to export helmet object')
                    return
                }
                downloadBlob(blob, 'helmet.' + blob.ext)
                const gltfJSON = await blob.text()
                console.log(JSON.parse(gltfJSON))
                console.log('JSON Size', gltfJSON.length)
            }},
        ],
    })

}

_testStart()
init().finally(_testFinish)
