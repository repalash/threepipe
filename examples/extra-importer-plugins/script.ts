import {
    _testFinish, _testStart,
    DropzonePlugin,
    GLTFAnimationPlugin,
    HemisphereLight,
    IObject3D,
    LoadingScreenPlugin,
    ThreeViewer,
} from 'threepipe'
import {
    AMFLoadPlugin,
    BVHLoadPlugin,
    ColladaLoadPlugin,
    GCodeLoadPlugin,
    LDrawLoadPlugin,
    MDDLoadPlugin,
    PCDLoadPlugin,
    TDSLoadPlugin,
    ThreeMFLoadPlugin,
    TiltLoadPlugin,
    VOXLoadPlugin,
    VRMLLoadPlugin,
    VTKLoadPlugin,
    XYZLoadPlugin,
} from '@threepipe/plugins-extra-importers'
import {createExampleCard} from '../examples-utils/example-card.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            addOptions: {
                disposeSceneObjects: true,
            },
        },
        plugins: [LoadingScreenPlugin],
    })
    viewer.addPluginsSync([
        GLTFAnimationPlugin,

        TDSLoadPlugin,
        ThreeMFLoadPlugin,
        ColladaLoadPlugin,
        AMFLoadPlugin,
        GCodeLoadPlugin,
        BVHLoadPlugin,
        VOXLoadPlugin,
        MDDLoadPlugin,
        PCDLoadPlugin,
        TiltLoadPlugin,
        VRMLLoadPlugin,
        LDrawLoadPlugin,
        VTKLoadPlugin,
        XYZLoadPlugin,

    ])

    viewer.getPlugin(GLTFAnimationPlugin)!.autoplayOnLoad = true

    setupStage(viewer, {background: '#dcd8d0'})
    // in the root, not the model root: replacing the model (a drop, disposeSceneObjects) keeps the light
    viewer.scene.addObject(new HemisphereLight(0xffffff, 0x444444, 2), {addToRoot: true})
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // the portalgun .3ds file asks for its texture next to it (portalgun/color.jpg), but the file is in portalgun/textures:
    // a URL modifier of the importer loads it from there.
    // todo - there should be an import option to set the base path of the files a model references (like
    //  TDSLoader.setResourcePath), so this modifier is not needed
    viewer.assetManager.importer.addURLModifier(url => url.replace(/\/3ds\/portalgun\/(?!textures\/)([^/]+\.jpg)$/, '/3ds/portalgun/textures/$1'))

    const urls = [
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/3ds/portalgun/portalgun.3ds', // its texture: see the URL modifier above
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/3mf/cube_gears.3mf',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/collada/elf/elf.dae',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/amf/rook.amf',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/gcode/benchy.gcode',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/bvh/pirouette.bvh',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/vox/monu10.vox',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/mdd/cube.mdd',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/pcd/binary/Zaghetto.pcd',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/tilt/BRUSH_DOME.tilt',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/ldraw/officialLibrary/models/car.ldr_Packed.mpd',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/vtk/bunny.vtk',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/vtk/cube_binary.vtp',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/xyz/helix_201.xyz',
        'https://cdn.jsdelivr.net/gh/repalash/three.js-modded@v0.157.1004/examples/models/vrml/meshWithTexture.wrl',
    ]

    // all at once, each one the same size, in rows on the ground
    const loadStart = performance.now()
    const results = await Promise.allSettled(urls.map(async url => viewer.load<IObject3D>(url, {autoScale: false, autoCenter: false})))
    const loadMs = Math.round(performance.now() - loadStart)
    const models = results.map((r, i) => {
        const object = r.status === 'fulfilled' ? r.value : undefined
        const file = urls[i].split('/').pop()!
        if (object) object.name = file
        return {file, ext: file.split('.').pop()!.replace(/_Packed$/, ''), object}
    }).filter(m => m.object)
    arrange(models.map(m => m.object), {size: 1, gap: 0.6, columns: 5})

    viewer.scene.mainCamera.position.set(0, 4, 6)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    // fly to one model, or back to all of them
    const state = {focus: 'All'}
    const focus = async(name: string) => {
        state.focus = name
        const model = models.find(m => m.file === name)
        await viewer.fitToView(model ? model.object : undefined, model ? 2 : 1.1, 800)
    }

    createExampleCard(viewer, {
        description: [
            'The importers of @threepipe/plugins-extra-importers: 14 more formats, from 3D printing (3MF, AMF, G-code), scanning (PCD, XYZ, VTK) and older tools (3DS, Collada, VRML, LDraw, MagicaVoxel, Tilt Brush), to motion (BVH, MDD).',
            'One model of each, side by side. Pick one to fly to it, or drop any of these formats on the page.',
        ],
        actions: [
            {
                type: 'dropdown', label: 'Look at', icon: 'eye',
                children: ['All', ...models.map(m => m.file)].map(label => ({label, value: label})),
                getValue: () => state.focus, setValue: focus,
            },
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Files', getValue: () => models.length.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${loadMs} ms`},
        ],
    })

}

_testStart()
init().finally(_testFinish)

