import {
    AViewerPluginEventMap,
    AViewerPluginSync,
    CanvasSnapshotPlugin,
    IViewerEvent,
    IViewerPlugin,
    ThreeViewer,
    uiButton,
    uiFolderContainer,
    uiInput,
    UiObjectConfig,
    UndoManagerPlugin,
} from 'threepipe'
import * as THREE from 'threepipe'
import {agentSocketTools, UiConfigRendererAgent} from 'uiconfig.js/agent'
import type {AgentScriptDecision} from 'uiconfig.js/agent'
import {AgentSocketApp, AgentSocketConnectOptions, AgentSocketLink, loadAgentSocketRuntime} from './runtime'
import {selectionConfig, threepipeHelpers} from './threepipeHelpers'

export interface AgentSocketPluginOptions {
    /** The app's name for agent-socket (`[A-Za-z0-9_.-]`, shown in its tools.json). Default `threepipe` */
    appId?: string
    /** What the app is, in a sentence or two, for the agent. */
    appDescription?: string
    /**
     * Text added after the plugin's own instructions for the agent, for every connection (the link and inside a chat):
     * what this app is for, its common settings, what to do in it
     */
    agentsMd?: string
    /** The relay. Default `https://agentsocket.dev` */
    relay?: string
    /** Where agent-socket's runtime is loaded from when the page has none. Default `<relay>/apps/runtime.js` */
    runtimeUrl?: string
    /**
     * Let the agent run scripts in the page (one `ui_script` tool, with the helpers as `h`, and {@link scope}), instead
     * of one helper per call (`ui_call`). Default false: turn it on where the agent may run any code in the app.
     */
    codeMode?: boolean
    /**
     * What a script sees next to `h` with {@link codeMode}. Default `{viewer, THREE}`: `THREE` is threepipe's module
     * (three.js's classes and threepipe's: `Mesh`, `BoxGeometry`, `PhysicalMaterial`, `Group`, `DirectionalLight2`...)
     */
    scope?: Record<string, unknown>
    /** With {@link codeMode}: asked before each script, see uiconfig.js's `UiConfigRendererAgent.approveScript`. Unset, scripts run without asking. */
    approveScript?: (script: {code: string, why: string}) => boolean | AgentScriptDecision | Promise<boolean | AgentScriptDecision>
    /**
     * The settings the agent sees: `'plugins'` (default), the viewer's and every plugin's settings, as plugins come
     * and go; `'none'` to add them yourself with `plugin.agent.appendChild(config)`.
     */
    settings?: 'plugins' | 'none'
}

/** {@link AgentSocketPlugin.connect}'s options. The rest are agent-socket's `connect()` options. */
export interface AgentSocketPluginConnectOptions extends Partial<Pick<AgentSocketConnectOptions, 'boot' | 'teardown' | 'card' | 'el'>> {
    /**
     * Keep the scene (a .glb with the viewer's settings and camera) for Continue on a later card inside an AI chat.
     * Default true; or your own save and restore.
     */
    keep?: boolean | {save: () => unknown | Promise<unknown>, restore: (state: unknown) => void | Promise<void>}
    /** Text added after the plugin's own instructions for the agent (what this app is for, what to do in it) */
    agentsMd?: string
}

export interface AgentSocketPluginEventMap extends AViewerPluginEventMap {
    connect: {app: AgentSocketApp}
    link: {link: AgentSocketLink}
}

function canEval() {
    try {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        return new Function('return 1')() === 1
    } catch {
        return false
    }
}

/** What a script sees next to `h` by default: the viewer, and threepipe's module as `THREE` */
export function agentScope(viewer: ThreeViewer): Record<string, unknown> {
    return {viewer, THREE}
}

const AGENTS_MD = `# A threepipe 3D app

A 3D viewer made with threepipe (https://threepipe.org). You reach the same settings a person sees in its panels, and a
few helpers for the 3D scene:

- The settings: \`outline()\` lists them by path (label slugs, like \`scene/environment-intensity\`); \`find(words)\`,
  \`get(path)\`, \`set(path, value)\`, \`press(path)\`. Changes go through the app, so they are undoable (\`history()\`,
  \`undo()\`), and the person's own changes show in \`changes()\`.
- The scene: \`scene()\` lists the objects; \`select(name)\` shows an object's and its material's settings in the
  "Picker" folder; \`load(url)\` adds a model or a scene file; \`camera()\` reads or sets the view.
- Building a scene (scripts): \`THREE\` is threepipe's module, with three.js's classes and threepipe's. Make objects
  with it and add them with \`add(object, parent?)\`, one undo step each; \`remove(name)\` takes one out:
  \`h.add(new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.PhysicalMaterial({color: '#ff8800', roughness: 0.3})))\`.
  Lights too (\`new THREE.DirectionalLight2(0xffffff, 2)\`), and groups (\`new THREE.Group()\`, then \`add(child, 'group name')\`).
- \`render()\` shows you what the viewer draws now, as an image. Look after a change, it is the best check. A hidden page
  (a background tab, a closed card) draws no frames: render() then says so instead of waiting.
`

/**
 * Lets an AI agent use the app: the settings of the viewer and its plugins (the same ones the UI shows, through
 * uiconfig.js's agent renderer, {@link agent}), a render, the scene, loading and the camera.
 *
 * {@link connect} serves them through agent-socket (https://agentsocket.dev): on any page it gives a link to paste into
 * any agent (Claude, ChatGPT, Codex, a shell with curl); inside an AI chat that shows MCP Apps (claude.ai), the same
 * page opens in the chat as an app, with the scene kept across the chat's cards.
 *
 * ```ts
 * const ai = viewer.addPluginSync(new AgentSocketPlugin({codeMode: true}))
 * const link = await ai.connectLink()   // paste link.url into an agent
 * ```
 */
@uiFolderContainer('AI Agent', {expanded: true})
export class AgentSocketPlugin extends AViewerPluginSync<AgentSocketPluginEventMap> {
    public static readonly PluginType = 'AgentSocketPlugin'
    enabled = true
    // the undo history the agent shares with the person; snapshots that wait for the frame to settle (render())
    dependencies = [UndoManagerPlugin, CanvasSnapshotPlugin]
    // a connection is not part of a scene file
    toJSON: any = undefined

    /** The agent renderer: the settings and helpers the agent calls. Add configs or helpers to it directly. */
    readonly agent: UiConfigRendererAgent
    readonly options: AgentSocketPluginOptions
    /** The connection, once {@link connect} is done */
    app?: AgentSocketApp
    /** The last link {@link connectLink} made */
    @uiInput('Link', {readOnly: true})
        linkUrl = ''

    constructor(options: AgentSocketPluginOptions = {}) {
        super()
        this.options = options
        this.agent = new UiConfigRendererAgent()
        this.agent.codeMode = !!options.codeMode
        if (options.approveScript) this.agent.approveScript = options.approveScript
        // the camera's undo step is the agent's: in its history, and in the step of the script that moved it
        for (const h of threepipeHelpers(() => this._viewer, step => this.agent.recordStep(step))) this.agent.addHelper(h.doc, h.fn)
    }

    get relay() {
        return (this.options.relay || 'https://agentsocket.dev').replace(/\/+$/, '')
    }

    private _ownManager?: UiConfigRendererAgent['undoManager']
    private _plugins = new Map<IViewerPlugin, UiObjectConfig>()
    private _viewerRoot?: UiObjectConfig
    private _selection = selectionConfig(() => this._viewer)

    onAdded(viewer: ThreeViewer): void {
        super.onAdded(viewer)
        this.agent.scope = this.options.scope ?? agentScope(viewer)
        // One history for the person and the agent: the app's undo manager, with the agent renderer's presets
        const undo = viewer.getPlugin(UndoManagerPlugin)?.undoManager
        if (undo && undo !== this.agent.undoManager) {
            this._ownManager = this.agent.undoManager
            if (this._ownManager) Object.assign(undo.presets, this._ownManager.presets)
            this.agent.undoManager = undo
            this.agent.seen()
        }
        undo?.addChangeListener(this._undoChanged)
        if ((this.options.settings ?? 'plugins') === 'plugins') {
            this._viewerRoot = viewer.uiConfig
            if (this._viewerRoot) this.agent.appendChild(this._viewerRoot)
            this.agent.appendChild(this._selection)
            for (const p of Object.values(viewer.plugins)) this._pluginAdded({plugin: p})
            viewer.addEventListener('addPlugin', this._pluginAdded)
            viewer.addEventListener('removePlugin', this._pluginRemoved)
        }
    }

    onRemove(viewer: ThreeViewer): void {
        viewer.removeEventListener('addPlugin', this._pluginAdded)
        viewer.removeEventListener('removePlugin', this._pluginRemoved)
        this.agent.undoManager?.removeChangeListener(this._undoChanged)
        // what this plugin added; configs the app appended itself stay
        for (const c of [this._viewerRoot, this._selection, ...this._plugins.values()]) if (c) this.agent.removeChild(c)
        this._viewerRoot = undefined
        this._plugins.clear()
        if (this._ownManager) {
            this.agent.undoManager = this._ownManager
            this._ownManager = undefined
        }
        super.onRemove(viewer)
    }

    private _pluginAdded = (e: IViewerEvent | {plugin?: IViewerPlugin}) => {
        const p = e.plugin
        if (!p || p === this || this._plugins.has(p) || !p.uiConfig) return
        this._plugins.set(p, p.uiConfig)
        this.agent.appendChild(p.uiConfig)
    }

    private _pluginRemoved = (e: IViewerEvent | {plugin?: IViewerPlugin}) => {
        const config = e.plugin && this._plugins.get(e.plugin)
        if (!config) return
        this._plugins.delete(e.plugin!)
        this.agent.removeChild(config)
    }

    // The person's edits (and the agent's) are kept for Continue on a later card; app.save() asks the app for the scene.
    private _saveTimer?: ReturnType<typeof setTimeout>
    private _undoChanged = (e: {action: string}) => {
        // 'pending': a command still running or waiting, not a change of the history (ts-browser-helpers 0.25)
        if (e.action === 'pending' || !this.app?.save) return
        clearTimeout(this._saveTimer)
        this._saveTimer = setTimeout(() => void this.app?.save?.().catch(() => false), 2000)
    }

    /** The scene as a .glb with the viewer's settings (and so its camera), for {@link connect}'s keep */
    async saveScene(): Promise<Blob | undefined> {
        if (!this._viewer) return undefined
        return await this._viewer.exportScene({viewerConfig: true}) ?? undefined
    }

    /** Loads a scene {@link saveScene} made, in place of the scene's models */
    async restoreScene(state: unknown): Promise<void> {
        if (!this._viewer) throw new Error('the viewer is not ready')
        if (!(state instanceof Blob)) throw new Error('the kept scene is not a file')
        // threepipe's importer reads a file through a blob: URL; a frame whose CSP has no blob: in connect-src (the MCP
        // Apps spec's default) can't, and the importer then gives nothing back
        const res = await this._viewer.load(new File([state], 'scene.glb'), {clearSceneObjects: true})
        if (!res) throw new Error('the kept scene did not load (a page that may not fetch blob: URLs cannot read it)')
    }

    /**
     * Serves the app through agent-socket. On a page in an AI chat that shows MCP Apps (under agent-socket's loader),
     * the app opens there when the person clicks Open on its card: `boot` then runs, in the card's element (default:
     * the viewer's container moves into it). Anywhere else, `boot` runs at once and the app gets a link door: see
     * {@link connectLink}.
     */
    async connect(options: AgentSocketPluginConnectOptions = {}): Promise<AgentSocketApp> {
        if (this.app) return this.app
        if (this._connecting) return this._connecting
        this._connecting = this._connect(options).finally(() => this._connecting = undefined)
        return this._connecting
    }

    private _connecting?: Promise<AgentSocketApp>

    private async _connect(options: AgentSocketPluginConnectOptions): Promise<AgentSocketApp> {
        const runtime = await loadAgentSocketRuntime(this.options.runtimeUrl || this.relay + '/apps/runtime.js')
        // Scripts need eval (new Function); where the page's CSP has no 'unsafe-eval' the agent calls one helper at a time
        if (this.agent.codeMode && !canEval()) {
            console.warn('AgentSocketPlugin: this page cannot run scripts (no \'unsafe-eval\' in its Content Security Policy); the agent calls one helper at a time')
            this.agent.codeMode = false
        }
        // a long call (a person approving a script) can finish before connect() answers: kept until then
        const conn: {app?: AgentSocketApp} = {}
        const pending: [string, {status?: number, body?: unknown}][] = []
        const {agentsMd, tools} = agentSocketTools(this.agent, {completeTask: (id, r) => conn.app ? conn.app.completeTask(id, r) : pending.push([id, r])})
        const keep = options.keep ?? true
        const kept = keep === true ? {save: () => this.saveScene(), restore: (s: unknown) => this.restoreScene(s)} : keep || undefined
        const app = conn.app = await runtime.connect({
            appId: this.options.appId || 'threepipe',
            appDescription: this.options.appDescription,
            agentsMd: AGENTS_MD + [this.options.agentsMd, options.agentsMd].filter(Boolean).map(t => '\n' + t + '\n').join('') + '\n' + agentsMd,
            tools,
            baseUrl: this.relay,
            boot: options.boot ?? (el => this._defaultBoot(el)),
            teardown: options.teardown,
            card: options.card,
            el: options.el,
            ...kept ? {save: kept.save, restore: kept.restore} : {},
        })
        this.app = app
        for (const [id, r] of pending.splice(0)) app.completeTask(id, r)
        this.dispatchEvent({type: 'connect', app})
        return app
    }

    // The viewer's container moves into the card's element, unless it is in it already (the link door's body)
    private _defaultBoot(el: HTMLElement) {
        const container = this._viewer?.container
        if (!container) throw new Error('add AgentSocketPlugin to a viewer before the app opens, or give connect() a boot')
        if (!el.contains(container)) {
            container.style.width = '100%'
            container.style.height = '100%'
            el.appendChild(container)
        }
    }

    /**
     * Connects (the link door) and makes a link for an agent: paste `link.url` into the agent's chat. Each call makes
     * a new link; `label` names it in the app's list of links.
     */
    async connectLink(label = 'agent'): Promise<AgentSocketLink> {
        const app = await this.connect()
        if (!app.session) throw new Error('this page is inside an AI chat: the agent there uses it directly, no link needed')
        const link = await app.session.mintAgentToken({label})
        this.linkUrl = link.url
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
        this.dispatchEvent({type: 'link', link})
        return link
    }

    /** What to paste into an agent's chat: a line on what the link is, and the link */
    static PromptForLink(url: string) {
        return `Use my 3D app through this link (curl, or the agentsocket.dev MCP): ${url}`
    }

    @uiButton('Connect AI (copy link)')
    async connectAndCopy() {
        const link = await this.connectLink()
        const text = AgentSocketPlugin.PromptForLink(link.url)
        try {
            await navigator.clipboard.writeText(text)
            await this._viewer?.dialog.alert('Copied. Paste it into your AI chat:\n\n' + text)
        } catch {
            await this._viewer?.dialog.alert('Paste this into your AI chat:\n\n' + text)
        }
    }

    /** Ends the link door's session: its links stop working. (Inside an AI chat the app stays connected to the chat.) */
    @uiButton('Disconnect')
    disconnect() {
        if (this.app?.door !== 'link') return
        this.app.session?.close()
        this.app = undefined
        this.linkUrl = ''
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
    }

    declare uiConfig: UiObjectConfig

    dispose() {
        clearTimeout(this._saveTimer)
        this.disconnect()
        super.dispose()
    }
}
