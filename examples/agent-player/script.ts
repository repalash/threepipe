import {
    _testFinish,
    _testStart,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight2,
    Group2,
    HemisphereLight,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PickingPlugin,
    SphereGeometry,
    SSAAPlugin,
    ThreeViewer,
} from 'threepipe'
import {AgentPlayerPlugin} from '@threepipe/plugin-agent-socket/player'

// A game that one plays alone, or with an AI: nine lamps, and a click on one turns it and the lamps beside it. "Play with an AI" makes a link for
// any AI chat (Claude, ChatGPT...). The AI then has a cursor of its own in this page. It sees what is on the screen and presses what is there, as the
// person does: nothing in this file is made for it but `AgentPlayerPlugin` with the list of things that one can point at.

const SIZE = 3
const GAP = 1.5 // metres from lamp to lamp

interface Lamp {name: string, x: number, z: number, isLit: boolean, glass: PhysicalMaterial}

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: false,
        plugins: [LoadingScreenPlugin, SSAAPlugin],
    })
    viewer.scene.backgroundColor = new Color('#23283f')
    viewer.scene.addObject(new HemisphereLight('#dfe4ff', '#6b6076', 1.6) as any)
    const moon = new DirectionalLight2('#ffffff', 1.2)
    moon.position.set(-4, 8, 5)
    viewer.scene.addObject(moon)
    const camera = viewer.scene.mainCamera
    camera.position.set(0, 6, 5.6)
    camera.target.set(0, 0.7, 0)
    camera.setDirty()

    // the lamps
    const ground = new Mesh(new CircleGeometry(4.5, 64), new PhysicalMaterial({color: '#5f7468', roughness: 1}))
    ground.rotateX(-Math.PI / 2)
    viewer.scene.addObject(ground)
    const post = new CylinderGeometry(0.1, 0.16, 0.5, 24), ball = new SphereGeometry(0.34, 32, 24), stone = new PhysicalMaterial({color: '#9aa3bd', roughness: 0.9})
    const lamps = Array.from({length: SIZE * SIZE}, (_, i): Lamp => {
        const column = i % SIZE, row = Math.floor(i / SIZE), x = (column - (SIZE - 1) / 2) * GAP, z = (row - (SIZE - 1) / 2) * GAP
        const lamp = {name: `lamp ${'ABC'[column]}${row + 1}`, x, z, isLit: false, glass: new PhysicalMaterial({roughness: 0.35})}
        const object = new Group2(), foot = new Mesh(post, stone), glass = new Mesh(ball, lamp.glass)
        object.name = lamp.name
        foot.position.y = 0.25
        glass.position.y = 0.8
        object.add(foot, glass)
        object.position.set(x, 0, z)
        viewer.scene.addObject(object)
        return lamp
    })

    // the game
    const status = document.querySelector<HTMLElement>('#hud [role=status]')!
    let moves = 0
    const show = () => {
        for (const {glass, isLit} of lamps) {
            glass.color.set(isLit ? '#ffdf9e' : '#39405c')
            glass.emissive.set(isLit ? '#ffb13d' : '#000000')
            glass.setDirty()
        }
        const dark = lamps.filter(o => !o.isLit).length
        status.textContent = dark ? `Light every lamp: ${dark} ${dark === 1 ? 'is' : 'are'} dark. Moves: ${moves}` : `All lamps are lit, in ${moves} moves!`
    }
    const turn = (lamp: Lamp) => {
        for (const o of lamps) if (Math.abs(o.x - lamp.x) + Math.abs(o.z - lamp.z) < GAP * 1.1) o.isLit = !o.isLit
    }
    // begins with all of them lit and plays backwards, so there is always a way
    const start = (played: string[]) => {
        for (const o of lamps) o.isLit = true
        for (const o of lamps) if (played.includes(o.name)) turn(o)
        moves = 0
        show()
    }
    start(['lamp A1', 'lamp B2', 'lamp C2'])
    document.getElementById('new-game')!.onclick = () => {
        const order = lamps.map(o => o.name).sort(() => Math.random() - 0.5)
        start(order.slice(0, 3 + Math.floor(Math.random() * 3)))
    }
    const picking = viewer.addPluginSync(PickingPlugin)
    picking.addEventListener('hitObject', e => {
        let hit = e.intersects.selectedObject as IObject3D | null
        e.intersects.selectedObject = null // a lamp is played, not selected
        while (hit && !hit.name.startsWith('lamp')) hit = hit.parent as IObject3D | null
        const lamp = lamps.find(o => o.name === hit?.name)
        if (!lamp || lamps.every(o => o.isLit)) return
        turn(lamp)
        moves++
        show()
    })

    // somebody who plays along
    const friend = viewer.addPluginSync(new AgentPlayerPlugin({
        name: 'Nine Lamps',
        is: 'all nine lamps have to be lit. A click on a lamp turns it, and the lamps beside it too.',
        things: () => lamps.map(o => ({id: o.name, kind: 'lamp', says: o.isLit ? 'Lit' : 'Dark', at: () => o, high: 0.8})),
        state: () => ({moves, lit: lamps.filter(o => o.isLit).map(o => o.name), dark: lamps.filter(o => !o.isLit).map(o => o.name)}),
        about: ({thing}) => thing && {kind: 'lamp', title: 'A lamp', text: 'A click turns this lamp and those beside it: what is lit goes dark, and what is dark lights up.'},
        hints: '- The lamps stand in three columns (A to C, from the left) and three rows (1 to 3, from the back).',
    }))
    document.getElementById('play-along')!.onclick = () => friend.open()
}

_testStart()
init().finally(_testFinish)
