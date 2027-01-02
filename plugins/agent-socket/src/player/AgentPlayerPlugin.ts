import {AViewerPluginSync, IViewerEvent, Plane, Raycaster, ThreeViewer, UiObjectConfig, Vector2, Vector3} from 'threepipe'
import {AgentGame, AgentPlayer} from './AgentPlayer'
import {AgentField} from './hand'
import {agentPanel} from './panel'
import {isVisible, textOf} from './screen'

/** What a game says of itself: its name and what it is. The rest has a default, see {@link agentGame} */
export type AgentGameOptions = Partial<AgentGame> & Pick<AgentGame, 'name' | 'is'>

/** The ground (y = 0) as the main camera sees it */
export function agentField(viewer: ThreeViewer): AgentField {
    const ray = new Raycaster(), ground = new Plane(new Vector3(0, 1, 0), 0), v = new Vector3(), camera = () => viewer.scene.mainCamera
    return {
        canvas: viewer.canvas,
        page: ({x, z}, high = 0) => {
            const r = viewer.canvas.getBoundingClientRect()
            v.set(x, high, z).project(camera())
            return v.z > 1 ? {x: -999, y: -999} : {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height}
        },
        ground: p => {
            const r = viewer.canvas.getBoundingClientRect()
            ray.setFromCamera(new Vector2((p.x - r.left) / r.width * 2 - 1, 1 - (p.y - r.top) / r.height * 2), camera())
            const at = ray.ray.intersectPlane(ground, v)
            return at && {x: at.x, z: at.z}
        },
        get view() {
            const {position, target} = camera()
            return {x: target.x, z: target.z, far: position.distanceTo(target)}
        },
        // from the same side, and as steep as before
        set view({x, z, far}) {
            const c = camera(), from = c.position.clone().sub(c.target).setLength(far)
            c.target.set(x, c.target.y, z)
            c.position.copy(c.target).add(from)
            c.setDirty()
        },
        get range(): [number, number] {
            const {minDistance = 0, maxDistance = Infinity} = (camera().controls ?? {}) as {minDistance?: number, maxDistance?: number}
            return [Math.max(minDistance, camera().near * 2), Math.min(maxDistance, camera().far)]
        },
    }
}

/**
 * What an AI that plays along has to know of a game, with defaults from the viewer and the page: the ground under the main camera, the picture, and what the
 * page says (`role="status"`, as for a screen reader). A game gives its `things`, and whatever it has of the rest
 */
export function agentGame(viewer: ThreeViewer, options: AgentGameOptions): AgentGame {
    return {
        id: options.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game',
        field: agentField(viewer),
        windows: 'dialog, [role=dialog]',
        room: () => ({top: 0, bottom: 0}),
        screen: () => ({
            selected: [], pointer: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse',
            says: [...document.querySelectorAll<HTMLElement>('[role=status]')].filter(isVisible).map(o => textOf(o, 300)).filter(Boolean).join(' '),
        }),
        things: () => [],
        top: () => ({}),
        state: () => ({}),
        hold: () => undefined,
        looked: () => undefined,
        shot: async() => {
            viewer.setDirty()
            return await viewer.getScreenshotDataUrl({mimeType: 'image/jpeg', quality: 0.85}) ?? ''
        },
        ...options,
    }
}

/**
 * An AI plays along: the person makes a link and pastes it into their AI chat (Claude, ChatGPT...). The AI sees what is on the screen, and has a cursor of its
 * own there that presses the same buttons and things. It knows and can do no more than the person.
 *
 * ```ts
 * const ai = viewer.addPluginSync(new AgentPlayerPlugin({
 *     name: 'Lamps', is: 'one lights all lamps, and each one turns its neighbours too.',
 *     things: () => lamps.map(o => ({id: o.name, kind: 'lamp', says: o.on ? 'Lit' : 'Dark', at: () => o.position, high: 0.5})),
 * }))
 * button.onclick = () => ai.open()
 * ```
 *
 * For an agent that changes the app itself (all settings, the scene), see `AgentSocketPlugin`.
 */
export class AgentPlayerPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'AgentPlayerPlugin'
    enabled = true
    // a link is not part of a scene file
    toJSON: any = undefined

    /** Who plays along. There while the plugin is in a viewer */
    player?: AgentPlayer
    /** Opens or closes the window with the link */
    open: (on?: boolean) => void = () => undefined

    constructor(readonly options: AgentGameOptions) {
        super()
    }

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Play with an AI',
        children: [{type: 'button', label: 'Play with an AI', onClick: () => this.open()}],
    }

    /** Another player than {@link AgentPlayer}, for a game that changes how it plays */
    protected _makePlayer(viewer: ThreeViewer): AgentPlayer {
        return new AgentPlayer(agentGame(viewer, this.options), document.body)
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        const player = this.player = this._makePlayer(viewer), panel = agentPanel(player, document.body)
        this.open = panel.open
        this._closePanel = panel.dispose
        viewer.addEventListener('preFrame', this._preFrame)
        // the page was loaded again: the link goes on
        void player.connect(true).catch(e => viewer.console.warn('AgentPlayerPlugin: the link of before is gone.', e))
    }
    onRemove(viewer: ThreeViewer) {
        viewer.removeEventListener('preFrame', this._preFrame)
        this._closePanel?.()
        this.player?.dispose()
        this.player = undefined
        this.open = () => undefined
        super.onRemove(viewer)
    }
    private _closePanel?: () => void
    private _preFrame = (e: IViewerEvent) => this.player?.draw(Math.min(0.1, (e.deltaTime ?? 16) / 1000))
}
