import {_testFinish, _testStart, IMaterial, LoadingScreenPlugin, Mesh, SphereGeometry, ThreeViewer} from 'threepipe'
import {MaterialXPlugin} from '@threepipe/plugin-materialx'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({renderScale: 'auto', canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true,
    // the loader of .mtlx files, and the material extension that adds the GLSL of procedural graphs
    plugins: [new LoadingScreenPlugin({preset: 'Holographic'}), MaterialXPlugin],
})

// The examples of the MaterialX repository (Apache-2.0), at the release the plugin's node library comes from
const mxExamples = 'https://raw.githubusercontent.com/AcademySoftwareFoundation/MaterialX/v1.39.6/resources/Materials/Examples/'

// A MaterialX document written inline: a 3D fractal noise of the object position that moves with the `time` node
// (the viewer timeline). It is generated as GLSL, as are the graphs of the procedural examples.
const animatedNoise = `<?xml version="1.0"?>
<materialx version="1.39">
  <nodegraph name="NG_flow">
    <position name="pos" type="vector3" />
    <time name="t" type="float" />
    <multiply name="drift" type="vector3">
      <input name="in1" type="vector3" value="0, 0.4, 0" />
      <input name="in2" type="float" nodename="t" />
    </multiply>
    <multiply name="scaled" type="vector3">
      <input name="in1" type="vector3" nodename="pos" />
      <input name="in2" type="float" value="3" />
    </multiply>
    <add name="p" type="vector3">
      <input name="in1" type="vector3" nodename="scaled" />
      <input name="in2" type="vector3" nodename="drift" />
    </add>
    <fractal3d name="noise" type="float">
      <input name="position" type="vector3" nodename="p" />
      <input name="octaves" type="integer" value="4" />
    </fractal3d>
    <remap name="mask" type="float">
      <input name="in" type="float" nodename="noise" />
      <input name="inlow" type="float" value="-0.5" />
      <input name="inhigh" type="float" value="0.5" />
    </remap>
    <mix name="color" type="color3">
      <input name="fg" type="color3" value="1, 0.45, 0.05" />
      <input name="bg" type="color3" value="0.02, 0.05, 0.2" />
      <input name="mix" type="float" nodename="mask" />
    </mix>
    <output name="base_color" type="color3" nodename="color" />
    <output name="roughness" type="float" nodename="mask" />
  </nodegraph>
  <standard_surface name="SR_flow" type="surfaceshader">
    <input name="base_color" type="color3" nodegraph="NG_flow" output="base_color" />
    <input name="specular_roughness" type="float" nodegraph="NG_flow" output="roughness" />
  </standard_surface>
  <surfacematerial name="Flow" type="material">
    <input name="surfaceshader" type="surfaceshader" nodename="SR_flow" />
  </surfacematerial>
</materialx>`

const sources: {label: string, load: () => Promise<IMaterial | undefined>}[] = [
    // procedural graphs (GLSL generated from the MaterialX genglsl library)
    {label: 'Marble (procedural)', load: () => viewer.load<IMaterial>(mxExamples + 'StandardSurface/standard_surface_marble_solid.mtlx')},
    {label: 'Brick (procedural + images)', load: () => viewer.load<IMaterial>(mxExamples + 'StandardSurface/standard_surface_brick_procedural.mtlx')},
    {label: 'Onyx (hex tiling)', load: () => viewer.load<IMaterial>(mxExamples + 'StandardSurface/standard_surface_onyx_hextiled.mtlx')},
    {label: 'Inline, time node', load: () => viewer.load<IMaterial>(new File([animatedNoise], 'flow.mtlx'))},
    // texture materials (mapped onto PhysicalMaterial properties and maps)
    // Poly Haven (https://polyhaven.com/a/rock_wall_08, CC0): the .mtlx of their CDN, the loader finds its textures there
    {label: 'Poly Haven .mtlx', load: () => viewer.load<IMaterial>('https://dl.polyhaven.org/file/ph-assets/Textures/mtlx/1k/rock_wall_08/rock_wall_08_1k.mtlx', {
        // displacement moves the vertices: it needs a finely tessellated mesh, the 64x32 spheres here would look jagged
        materialx: {displacementFactor: 0},
    })},
    // An ambientCG zip (https://ambientcg.com/view?id=DiamondPlate003, CC0): the .mtlx in it, with its textures from the zip
    {label: 'ambientCG zip', load: () => viewer.load<IMaterial>('https://acg-download.struffelproductions.com/file/ambientCG-Web/download/DiamondPlate003_GWNMRtS9/DiamondPlate003_1K-JPG.zip', {
        materialx: {displacementFactor: 0},
    })},
    {label: 'Wood (tiled image)', load: () => viewer.load<IMaterial>(mxExamples + 'StandardSurface/standard_surface_wood_tiled.mtlx')},
    {label: 'Car paint (OpenPBR)', load: () => viewer.load<IMaterial>(mxExamples + 'OpenPbr/open_pbr_carpaint.mtlx')},
]

async function init() {
    viewer.timeline.endTime = 0 // the time node keeps increasing when the timeline runs

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: true})

    const materials = await Promise.all(sources.map(async s => s.load().catch(e => {
        console.error('Unable to load', s.label, e)
        return undefined
    })))

    const geometry = new SphereGeometry(0.5, 64, 32)
    materials.forEach((material, i) => {
        if (!material) return
        const sphere = new Mesh(geometry, material)
        sphere.name = sources[i].label
        sphere.position.set((i % 4 - 1.5) * 1.2, i < 4 ? 0.65 : -0.65, 0)
        viewer.scene.addObject(sphere)
    })
    viewer.scene.mainCamera.position.set(0, 0, 5.5)

    createExampleCard(viewer, {
        description: 'Loads MaterialX documents (.mtlx) with the MaterialXPlugin. Top: procedural graphs generated as GLSL (marble, brick, onyx hex tiling, an inline graph with the time node). ' +
            'Bottom: texture materials mapped onto PhysicalMaterial (a Poly Haven .mtlx, an ambientCG zip, a tiled wood, an OpenPBR car paint).',
        actions: [
            {type: 'button', label: 'Play/Pause time', icon: 'play', value: () => {
                if (viewer.timeline.running) viewer.timeline.stop()
                else viewer.timeline.start()
            }},
        ],
    })
}

_testStart()
init().finally(_testFinish)
