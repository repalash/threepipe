import {
    _testFinish, _testStart,
    BoxGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Group,
    IMaterial,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PickingPlugin,
    PlaneGeometry,
    SphereGeometry,
    ThreeViewer,
    TorusGeometry,
    TransformControlsPlugin,
    UndoManagerPlugin,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard, viewerActionButton} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Paper', colors: ['#b07a4a', '#3f7f5f', '#c03a35']}), UndoManagerPlugin],
    })
    viewer.scene.setBackgroundColor(0xe9e6e1) // first, the loading screen has it too

    const picking = viewer.addPluginSync(PickingPlugin)
    picking.hoverEnabled = true
    // the gizmo follows the selection; off at the start, so a click only selects
    const gizmo = viewer.addPluginSync(TransformControlsPlugin)
    gizmo.enabled = false

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const deskScene = makeDesk()
    viewer.scene.addObject(deskScene)
    // a three-quarter view from above the desk
    const camera = viewer.scene.mainCamera
    camera.position.set(2.6, 3.3, 4.1)
    camera.target.set(0, 1.3, 0)
    camera.setDirty()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(PickingPlugin, {expanded: true})
    ui.setupPluginUi(TransformControlsPlugin)

    // "Pick whole groups": a click on a part selects the group it belongs to (the Lamp, the Books...). A `hitObject`
    // listener can change what a click selects (`selectedObject`), or set it to null to select nothing. Only in Objects
    // mode: a group has no material or geometry to select.
    const groups = {enabled: false}
    picking.addEventListener('hitObject', (e) => {
        const hit = e.intersects.selectedObject as IObject3D | null
        if (!groups.enabled || !hit || picking.selectionMode !== 'object') return
        let o = hit
        while (o.parent && o.parent !== deskScene && o.parent.userData.group) o = o.parent as IObject3D
        e.intersects.selectedObject = o.userData.group ? o : hit
    })

    const nameOf = (o?: {name?: string, uuid?: string, type?: string} | null) => o ? o.name || o.type || o.uuid?.slice(0, 8) || '' : ''
    const selected = () => picking.getSelectedObjects()
    const first = () => selected()[0] as any

    createExampleCard(viewer, {
        description: [
            'Click a part to select it (a box shows it), Shift or Ctrl/Cmd + click to add more, Esc to clear. The rows follow the hover and the selection.',
            'Materials mode selects the material: the brass is on three parts. Pick whole groups uses the hitObject event to select the Lamp, not its shade. The floor is not pickable (userData.userSelectable = false).',
        ],
        actions: [
            {type: 'monitor', label: 'Hovered', getValue: () => nameOf(picking.picker?.hoverObject as any) || '-'},
            {type: 'monitor', label: 'Selected', getValue: () => {
                const s = selected()
                if (!s.length) return '-'
                if (s.length > 1) return `${s.length} objects`
                const o = s[0] as any
                return `${nameOf(o)} · ${o.isMaterial ? 'material' : o.isBufferGeometry ? 'geometry' : o.isObject3D ? (o.children?.length && !o.isMesh ? 'group' : 'mesh') : o.type}`
            }},
            {type: 'monitor', label: 'Path', getValue: () => {
                const o = first()
                if (!o?.isObject3D) return '-'
                const names: string[] = []
                for (let p = o; p && p !== deskScene.parent; p = p.parent) names.unshift(nameOf(p))
                return names.join(' › ')
            }},
            {type: 'monitor', label: 'Material', getValue: () => {
                const o = first()
                const m = (o?.isMaterial ? o : o?.material) as IMaterial | undefined
                if (!m || Array.isArray(m)) return '-'
                const users = m.appliedMeshes?.size ?? 0
                return `${m.name || m.type}${users > 1 ? ` · on ${users} meshes` : ''}`
            }},
            {type: 'folder', label: 'Options', children: [
                {type: 'dropdown', label: 'Select', icon: 'shapes', property: [picking, 'selectionMode'], children: [
                    {label: 'Objects', value: 'object'}, {label: 'Materials', value: 'material'}, {label: 'Geometries', value: 'geometry'},
                ]},
                {type: 'checkbox', label: 'Pick whole groups', icon: 'box', property: [groups, 'enabled']},
                {type: 'checkbox', label: 'Focus on select', icon: 'scan', property: [picking, 'autoFocus']},
                {type: 'checkbox', label: 'Gizmo', icon: 'move', property: [gizmo, 'enabled']},
            ]},
            // the actions of the selection (viewer.actions): the tooltip shows the key
            {type: 'folder', label: 'Selection', children: [
                ...viewerActionButton(viewer, 'picking.focus'),
                ...viewerActionButton(viewer, 'picking.selectParent'),
                ...viewerActionButton(viewer, 'picking.toggleVisibility'),
                ...viewerActionButton(viewer, 'picking.duplicate'),
                ...viewerActionButton(viewer, 'picking.delete'),
                ...viewerActionButton(viewer, 'undo'),
            ]},
        ],
    })

}

// A desk with named parts in groups. Some parts share a material: in Materials mode a click on one selects the
// material of all of them.
function makeDesk() {
    const wood = new PhysicalMaterial({name: 'Oak', color: new Color('#a0703f'), roughness: 0.55})
    const brass = new PhysicalMaterial({name: 'Brass', color: new Color('#d8b25c'), metalness: 1, roughness: 0.25})
    const paper = new PhysicalMaterial({name: 'Paper', color: new Color('#f1ece2'), roughness: 0.9})
    const mesh = (name: string, geometry: any, material: PhysicalMaterial, x = 0, y = 0, z = 0) => {
        const m = new Mesh(geometry, material)
        m.name = name
        m.position.set(x, y, z)
        return m
    }
    const group = (name: string, ...children: Mesh[]) => {
        const g = new Group()
        g.name = name
        g.userData.group = true
        g.add(...children)
        return g
    }

    const root = new Group()
    root.name = 'Desk scene'

    const floor = mesh('Floor', new PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new PhysicalMaterial({name: 'Floor', color: new Color('#cfc8bd'), roughness: 1}))
    floor.userData.userSelectable = false
    root.add(floor)

    const legs = [[-1.3, -0.6], [1.3, -0.6], [-1.3, 0.6], [1.3, 0.6]].map(([x, z], i) =>
        mesh(`Leg ${i + 1}`, new CylinderGeometry(0.05, 0.05, 1.5, 16), wood, x, 0.75, z))
    root.add(group('Desk', mesh('Top', new BoxGeometry(3, 0.08, 1.5), wood, 0, 1.54, 0), ...legs))

    const lampBase = mesh('Base', new CylinderGeometry(0.18, 0.2, 0.05, 32), brass, 0, 0.025, 0)
    const lampArm = mesh('Arm', new CylinderGeometry(0.02, 0.02, 0.7, 12), brass, 0, 0.37, 0)
    const lampShade = mesh('Shade', new CylinderGeometry(0.08, 0.22, 0.22, 32, 1, true), new PhysicalMaterial({name: 'Shade', color: new Color('#2f5d50'), roughness: 0.5, side: DoubleSide}), 0, 0.78, 0)
    const lamp = group('Lamp', lampBase, lampArm, lampShade)
    lamp.position.set(-1.05, 1.58, -0.35)
    root.add(lamp)

    const books = group('Books',
        mesh('Red book', new BoxGeometry(0.55, 0.08, 0.38), new PhysicalMaterial({name: 'Red cover', color: new Color('#9b2f2f'), roughness: 0.6}), 0, 0.04, 0),
        mesh('Blue book', new BoxGeometry(0.5, 0.07, 0.36), new PhysicalMaterial({name: 'Blue cover', color: new Color('#2f4f8f'), roughness: 0.6}), 0.02, 0.115, 0),
        mesh('Notebook', new BoxGeometry(0.42, 0.04, 0.3), paper, -0.02, 0.17, 0),
    )
    books.position.set(0.85, 1.58, 0.2)
    books.rotation.y = 0.3
    root.add(books)

    const mug = group('Mug',
        mesh('Cup', new CylinderGeometry(0.09, 0.08, 0.2, 32), paper, 0, 0.1, 0),
        mesh('Handle', new TorusGeometry(0.055, 0.015, 12, 24), paper, 0.1, 0.1, 0),
    )
    mug.position.set(0.15, 1.58, 0.35)
    root.add(mug)

    const globe = group('Globe',
        mesh('Stand', new CylinderGeometry(0.1, 0.12, 0.04, 32), brass, 0, 0.02, 0),
        mesh('Sphere', new SphereGeometry(0.2, 48, 24), new PhysicalMaterial({name: 'Ocean', color: new Color('#3a7ca5'), roughness: 0.35}), 0, 0.27, 0),
    )
    globe.position.set(-0.3, 1.58, -0.35)
    root.add(globe)
    return root
}

_testStart()
init().finally(_testFinish)
