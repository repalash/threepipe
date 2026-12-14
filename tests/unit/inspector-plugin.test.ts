import {afterAll, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest'
import {BoxGeometry, Euler, EventDispatcher} from 'three'
import {Mesh, PhysicalMaterial, PickingPlugin, UiConfigRendererBase, type UiTooltipHook, UnlitMaterial, ViewerActions} from 'threepipe'

// The inspector of the tweakpane editor (plugins/tweakpane-editor/src/InspectorPlugin.ts), and the selectionUi option of
// the PickingPlugin that it uses. The node setup has no DOM: a small element with what the inspector uses, a fake
// Tweakpane renderer that records the uiConfigs it shows, a fake PickingPlugin and a fake MaterialPreviewPlugin.

class FakeElement {
    children: FakeElement[] = []
    parent?: FakeElement
    className = ''
    textContent = ''
    title = ''
    type = ''
    value = ''
    width = 0
    height = 0
    dataset: Record<string, string> = {}
    style: Record<string, any> = {}
    /** In the page: the app placed the inspector (a test sets false for an inspector out of the page) */
    isConnected = true
    private _attrs = new Map<string, string>()
    classList = {
        contains: (c: string) => this.className.split(' ').includes(c),
        toggle: (c: string, on = !this.classList.contains(c)) => {
            const rest = this.className.split(' ').filter(x => x && x !== c)
            this.className = (on ? [...rest, c] : rest).join(' ')
        },
        add: (c: string) => this.classList.toggle(c, true),
    }
    private _listeners = new Map<string, ((e: any) => void)[]>()
    constructor(readonly tagName: string) {}
    get parentElement() {
        return this.parent ?? null
    }
    /** `.class` only */
    closest(sel: string): FakeElement | null {
        return this.classList.contains(sel.slice(1)) ? this : this.parent?.closest(sel) ?? null
    }
    setAttribute(k: string, v: string) {
        this._attrs.set(k, v)
    }
    getAttribute(k: string) {
        return this._attrs.get(k) ?? null
    }
    /** `title` is the property here (the default tooltip hook removes it) */
    removeAttribute(k: string) {
        if (k === 'title') this.title = ''
        this._attrs.delete(k)
    }
    appendChild(c: FakeElement) {
        c.remove()
        c.parent = this
        this.children.push(c)
        return c
    }
    replaceChildren(...cs: FakeElement[]) {
        for (const c of [...this.children]) c.remove()
        cs.forEach(c => this.appendChild(c))
    }
    remove() {
        if (!this.parent) return
        this.parent.children = this.parent.children.filter(x => x !== this)
        this.parent = undefined
    }
    addEventListener(type: string, f: (e: any) => void) {
        this._listeners.set(type, [...this._listeners.get(type) ?? [], f])
    }
    fire(type: string, e: any = {}) {
        for (const f of this._listeners.get(type) ?? []) f({target: this, preventDefault: () => {}, ...e})
    }
    click() {
        this.fire('click')
    }
    getContext() {
        return {clearRect: () => {}, drawImage: () => {}}
    }
    setPointerCapture() {}
    getBoundingClientRect() {
        return {left: 100, right: 128, top: 10, bottom: 38, width: 28, height: 28}
    }
    disabled = false
    innerHTML = ''
    focused = false
    focus() {
        this.focused = true
    }
    all(): FakeElement[] {
        return this.children.flatMap(c => [c, ...c.all()])
    }
    find(cls: string) {
        return this.all().filter(e => e.classList.contains(cls))
    }
}

/** The Tweakpane renderer of the inspector: records the uiConfigs it shows */
const renderers: FakeRenderer[] = []
class FakeRenderer {
    shown: any[] = []
    title = 'Configuration'
    /** The bars of folder actions drawn with mountFolderActions (uiconfig-tweakpane) */
    mounted: {config: any, element: any, removed: boolean, refresh: () => void, remove: () => void}[] = []
    /** setValue of uiconfig.js: sets the property of the config */
    methods = {setValue: vi.fn(async(c: any, v: any) => {
        const [o, k] = typeof c.property === 'function' ? c.property() : c.property
        o[k] = v
        return true
    }), clickButton: vi.fn(async(c: any) => c.value?.())}
    added = false
    disposed = false
    /** As in uiconfig.js: the hook of this renderer, else the one of every renderer */
    tooltip?: UiTooltipHook | false
    get tooltipHook() {
        return this.tooltip === false ? undefined : this.tooltip ?? UiConfigRendererBase.Tooltip
    }
    constructor(..._args: any[]) {
        renderers.push(this)
    }
    protected _createUiContainer() {
        return new FakeElement('div')
    }
    appendChild(c: any) {
        this.shown.push(c)
    }
    mountFolderActions(config: any, element: any) {
        const m = {config, element, removed: false, refresh: vi.fn(), remove: () => void (m.removed = true)}
        this.mounted.push(m)
        return m
    }
    removeChild(c: any) {
        this.shown = this.shown.filter(x => x !== c)
    }
    onAdded() {
        this.added = true
    }
    onRemove() {
        this.added = false
    }
    dispose() {
        this.disposed = true
    }
}
vi.mock('@threepipe/plugin-tweakpane', () => ({TweakpaneUiPlugin: FakeRenderer}))

const doc = globalThis.document as any
const saved = {...doc}
beforeAll(() => {
    doc.createElement = (tag: string) => new FakeElement(tag)
})
afterAll(() => {
    for (const k of Object.keys(doc)) if (!(k in saved)) delete doc[k]
    Object.assign(doc, saved)
})

const {InspectorPlugin} = await import('../../plugins/tweakpane-editor/src/InspectorPlugin')
InspectorPlugin.InjectStyles = false

/** A PickingPlugin with a selection, and its event */
class FakePicking extends EventDispatcher<any> {
    selectionUi = true
    selected: any
    getSelectedObject() {
        return this.selected
    }
    getSelectedObjects() {
        return this.selected ? [this.selected] : []
    }
    select(o: any) {
        this.selected = o
        this.dispatchEvent({type: 'selectedObjectChanged', object: o})
    }
    objectSelectionUiConfig(o: any) {
        return [{type: 'button', label: 'Focus', object: o}]
    }
    runs: string[] = []
    /** The actions of the bar (InspectorPlugin.BarActions), as PickingPlugin.actions has them */
    actions = [
        {id: 'picking.focus', label: 'Focus', icon: '<svg/>', shortcut: 'KeyF', run: () => this.runs.push('focus')},
        {id: 'picking.toggleVisibility', label: 'Hide or show', icon: '<svg/>', shortcut: 'KeyH', run: () => this.runs.push('hide')},
        {id: 'picking.duplicate', label: 'Duplicate', icon: '<svg/>', shortcut: 'Mod+D', run: () => this.runs.push('duplicate')},
        {id: 'picking.delete', label: 'Delete', icon: '<svg/>', shortcut: ['Delete', 'Backspace'], run: () => this.runs.push('delete')},
        {id: 'picking.selectParent', label: 'Select the parent', icon: '<svg/>', enabled: () => !!this.selected?.parent, run: () => this.runs.push('parent')},
    ]
    objectMaterialManageUiConfig(o: any) {
        return [{type: 'button', label: 'Remove Material(s)', object: o}]
    }
}
const labels = (ui: FakeRenderer) => ui.shown.map(c => c.label)

let picking: FakePicking
let requests: {material: any, options: any}[]
let invalidated: any[]
const setup = () => {
    picking = new FakePicking()
    requests = []
    invalidated = []
    const previews = {request: (material: any, options: any) => {
        requests.push({material, options})
        return {cancel: () => {}}
    }, invalidate: (m: any) => invalidated.push(m)}
    const viewer = Object.assign(new EventDispatcher<any>(), {
        // what materialPreviewOptionsFromViewer reads: the environment of the scene and the screen pass
        scene: Object.assign(new EventDispatcher<any>(), {environment: null, environmentIntensity: 1, environmentRotation: new Euler()}),
        renderManager: {screenPass: {outputColorSpace: 'srgb'}},
        getPlugin: (p: any) => p === PickingPlugin ? picking : p?.PluginType === 'MaterialPreviewPlugin' ? previews : undefined,
        addPluginListener: () => {},
        removePluginListener: () => {},
        console,
        // every viewer has one; the fake PickingPlugin does not register its actions there
        actions: new ViewerActions(),
    })
    const inspector = new InspectorPlugin()
    inspector.onAdded(viewer as any)
    const el = inspector.element as unknown as FakeElement
    const tabs = () => el.find('isp-tab').map(t => t.textContent + (t.classList.contains('isp-on') ? '*' : ''))
    const ui = renderers[renderers.length - 1]
    return {inspector, viewer, el, tabs, ui}
}
const mesh = (...materials: any[]) => {
    const m = new Mesh(new BoxGeometry(), materials.length > 1 ? materials : materials[0])
    m.name = 'Box'
    // made when the object joins a scene; the mesh here is in none
    m.uiConfig = {type: 'folder', label: 'Box', children: []}
    return m
}

beforeEach(() => {
    renderers.length = 0
})

describe('InspectorPlugin', () => {
    test('shows the tabs of the selection and the uiConfig of the open tab; a pick of another mesh keeps the open tab', () => {
        const {el, tabs, ui} = setup()
        expect(tabs()).toEqual([])
        expect(el.find('isp-title')[0].textContent).toBe('Inspector')
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        expect(tabs()).toEqual(['Object*', 'Material', 'Geometry'])
        expect(el.find('isp-title')[0].textContent).toBe('Box')
        expect(ui.shown.at(-1)).toBe(a.uiConfig)
        el.find('isp-tab')[1].click()
        expect(ui.shown.at(-1)).toBe((a.material as any).uiConfig)
        const b = mesh(new PhysicalMaterial())
        picking.select(b)
        expect(tabs()).toEqual(['Object', 'Material*', 'Geometry'])
        expect(ui.shown.at(-1)).toBe((b.material as any).uiConfig)
        // a material alone: one tab, no tab bar; the open tab is kept for the next mesh
        picking.select(b.material)
        expect(tabs()).toEqual(['Material*'])
        expect(ui.shown).toEqual([(b.material as any).uiConfig])
        expect(el.find('isp-tabs')[0].style.display).toBe('none')
        picking.select(undefined)
        expect(tabs()).toEqual([])
        expect(ui.shown).toEqual([])
    })

    test('sends selectionChange on a change of the selection, not on a new material of the selected mesh', () => {
        const {inspector, viewer} = setup()
        const events: boolean[] = []
        inspector.addEventListener('selectionChange', e => events.push(e.hasSelection))
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        picking.select(mesh(new PhysicalMaterial())) // another selection: again, so the app swaps the inspector in
        const b = picking.selected
        b.material = new UnlitMaterial()
        viewer.scene.dispatchEvent({type: 'materialChanged', object: b})
        expect(events).toEqual([true, true])
        picking.select(undefined)
        expect(events).toEqual([true, true, false])
        expect(inspector.hasSelection).toBe(false)
    })

    test('shows the new material of the selected mesh', () => {
        const {el, ui, viewer} = setup()
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        el.find('isp-tab')[1].click()
        const m = new UnlitMaterial()
        a.material = m
        viewer.scene.dispatchEvent({type: 'materialChanged', object: a})
        expect(ui.shown.at(-1)).toBe(m.uiConfig)
    })

    test('shows the material actions of the PickingPlugin on the Material tab; Focus is in the bar, not in the settings', () => {
        const {el, ui} = setup()
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        expect(labels(ui)).toEqual(['Box'])
        el.find('isp-tab')[1].click()
        expect(labels(ui)).toEqual(['Remove Material(s)', (a.material as any).uiConfig.label])
        el.find('isp-tab')[2].click()
        expect(ui.shown).toEqual([a.geometry.uiConfig].filter(Boolean))
    })

    test('the head has the actions of the selected object as icons: the key in the tooltip, disabled when they cannot run', () => {
        const {el, inspector} = setup()
        const bar = () => el.find('isp-action')
        expect(bar()).toEqual([])
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        expect(bar().map(b => b.dataset.action)).toEqual(InspectorPlugin.BarActions)
        expect(bar().map(b => b.getAttribute('aria-label'))).toEqual(['Focus', 'Hide or show', 'Select the parent'])
        // the mesh has no parent: Select the parent cannot run
        expect(bar().map(b => b.getAttribute('aria-disabled'))).toEqual(['false', 'false', 'true'])
        bar()[1].fire('pointerenter')
        expect(bar()[1].title).toBe('Hide or show (H)')
        bar()[0].click()
        bar()[2].click()
        expect(picking.runs).toEqual(['focus'])
        // also on the Material tab: the selection is the object
        el.find('isp-tab')[1].click()
        expect(bar()).toHaveLength(3)
        // a material alone: no object, no bar
        picking.select(a.material)
        expect(bar()).toEqual([])
        expect(inspector.hasSelection).toBe(true)
    })

    test('an icon and a label that follow a state: Hide or show changes on an objectUpdate, and the button stays', () => {
        const {el, viewer} = setup()
        const p = picking
        // as PickingPlugin: getters that follow the selected object
        Object.defineProperties(p.actions[1], {
            label: {get: () => p.selected?.visible === false ? 'Show' : 'Hide'},
            icon: {get: () => p.selected?.visible === false ? '<svg eye-off/>' : '<svg eye/>'},
        })
        const a = mesh(new PhysicalMaterial())
        p.select(a)
        const hide = el.find('isp-action')[1]
        expect([hide.innerHTML, hide.getAttribute('aria-label'), hide.title]).toEqual(['<svg eye/>', 'Hide', 'Hide (H)'])
        a.visible = false
        viewer.scene.dispatchEvent({type: 'objectUpdate', object: a})
        expect(el.find('isp-action')[1]).toBe(hide)
        expect([hide.innerHTML, hide.getAttribute('aria-label'), hide.title]).toEqual(['<svg eye-off/>', 'Show', 'Show (H)'])
    })

    test('the tooltips of the icons use the tooltip hook of the renderer (the tippy.js tooltip of the editor), set again only on a change', () => {
        const {el, viewer, ui} = setup()
        const p = picking
        Object.defineProperty(p.actions[1], 'label', {get: () => p.selected?.visible === false ? 'Show' : 'Hide'})
        const tips: {element: any, text: string, label: string, shortcut?: string, removed: boolean}[] = []
        ui.tooltip = (element, text, {label, shortcut}) => {
            const t = {element, text, label, shortcut, removed: false}
            tips.push(t)
            return () => void (t.removed = true)
        }
        const live = () => tips.filter(t => !t.removed).map(t => [t.element.dataset.action, t.text, t.label, t.shortcut])
        const a = mesh(new PhysicalMaterial())
        p.select(a)
        expect(live()).toEqual([
            ['picking.focus', 'Focus (F)', 'Focus', 'F'],
            ['picking.toggleVisibility', 'Hide (H)', 'Hide', 'H'],
            ['picking.selectParent', 'Select the parent', 'Select the parent', undefined],
        ])
        // no native title next to the tippy.js tooltip
        expect(el.find('isp-action').map(b => b.title)).toEqual(['', '', ''])
        // a hover and an update with the same text keep the tooltip
        el.find('isp-action')[1].fire('pointerenter')
        viewer.scene.dispatchEvent({type: 'objectUpdate', object: a})
        expect(tips).toHaveLength(3)
        // a new label: that tooltip only is made again
        a.visible = false
        viewer.scene.dispatchEvent({type: 'objectUpdate', object: a})
        expect(tips).toHaveLength(4)
        expect(live()[2]).toEqual(['picking.toggleVisibility', 'Show (H)', 'Show', 'H'])
        // the bar goes (no object): its tooltips are removed with it
        p.select(a.material)
        expect(live()).toEqual([])
        // no hook on the renderer: no tooltip, the label stays the accessible name
        ui.tooltip = false
        p.select(a)
        expect(live()).toEqual([])
        expect(el.find('isp-action').map(b => [b.title, b.getAttribute('aria-label')])).toEqual([['', 'Focus'], ['', 'Show'], ['', 'Select the parent']])
    })

    test('the head draws the actions of the open tab (its context-menu buttons) with mountFolderActions; no Configuration header', () => {
        const {el, ui} = setup()
        expect(ui.title).toBe('')
        const head = el.find('isp-tab-actions')[0]
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        expect(ui.mounted.map(m => [m.config, m.element, m.removed])).toEqual([[a.uiConfig, head, false]])
        // a render for the same tab keeps the bar (it follows the renders of the folder itself)
        a.name = 'Renamed'
        picking.select(a)
        expect(ui.mounted).toHaveLength(1)
        // another tab: the bar of its uiConfig
        el.find('isp-tab')[1].click()
        const mat = (a.material as any).uiConfig
        expect(ui.mounted.map(m => [m.config, m.removed])).toEqual([[a.uiConfig, true], [mat, false]])
        // no selection: no bar
        picking.select(undefined)
        expect(ui.mounted.map(m => m.removed)).toEqual([true, true])
    })

    test('a menu taller than the window scrolls inside it, and stays inside the window', async() => {
        const {CustomContextMenu} = await import('threepipe')
        const {inspector} = setup()
        const menu = Object.assign(new FakeElement('div'), {offsetWidth: 180, offsetHeight: 300})
        vi.spyOn(CustomContextMenu, 'Create').mockImplementation(() => menu as any)
        vi.stubGlobal('innerWidth', 400)
        vi.stubGlobal('innerHeight', 200)
        try {
            ;(inspector as any)._showMenu({'A': () => {}}, 350, 150)
            expect(menu.style).toMatchObject({position: 'fixed', maxHeight: '184px', overflowY: 'auto', left: '212px', top: '8px'})
        } finally {
            vi.unstubAllGlobals()
        }
    })

    test('the bar runs the actions of viewer.actions there (its toasts) and shows the keys that the app set', async() => {
        // the key listener of viewer.actions goes on the window (globalThis in this setup)
        const win = new EventTarget()
        vi.stubGlobal('addEventListener', win.addEventListener.bind(win))
        vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win))
        const {el, viewer} = setup()
        const unregister = viewer.actions.register(picking.actions as any)
        try {
            viewer.actions.setShortcut('picking.focus', 'Shift+KeyF')
            const run = vi.spyOn(viewer.actions, 'run')
            picking.select(mesh(new PhysicalMaterial()))
            const focus = el.find('isp-action')[0]
            focus.fire('pointerenter')
            expect(focus.title).toBe('Focus (Shift+F)')
            // a key that the app removed is not shown (not the action's own key)
            viewer.actions.setShortcut('picking.focus', null)
            focus.fire('pointerenter')
            expect(focus.title).toBe('Focus')
            focus.click()
            await Promise.resolve()
            expect(run).toHaveBeenCalledWith('picking.focus')
            expect(picking.runs).toEqual(['focus'])
        } finally {
            unregister()
            vi.unstubAllGlobals()
        }
    })

    test('the keyboard focus stays on a bar button: after its action runs, and when the bar is made again', () => {
        const {el} = setup()
        try {
            picking.select(mesh(new PhysicalMaterial()))
            const hide = el.find('isp-action')[1]
            doc.activeElement = hide
            hide.click() // Enter or Space on the focused button
            expect(picking.runs).toEqual(['hide'])
            expect(el.find('isp-action')[1]).toBe(hide)
            // another selection makes the bar again: the button of the same action takes the focus
            picking.select(mesh(new PhysicalMaterial()))
            const hide2 = el.find('isp-action')[1]
            expect(hide2).not.toBe(hide)
            expect(hide2.focused).toBe(true)
        } finally {
            delete doc.activeElement
        }
    })

    test('an action that the app replaces in viewer.actions (the same id): the bar shows and runs the new one', async() => {
        const win = new EventTarget()
        vi.stubGlobal('addEventListener', win.addEventListener.bind(win))
        vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win))
        const {el, viewer} = setup()
        const unregister = viewer.actions.register(picking.actions as any)
        try {
            picking.select(mesh(new PhysicalMaterial()))
            viewer.actions.register({id: 'picking.focus', label: 'Frame', icon: '<svg frame/>', run: () => void picking.runs.push('frame')})
            const focus = el.find('isp-action')[0]
            expect([focus.innerHTML, focus.getAttribute('aria-label')]).toEqual(['<svg frame/>', 'Frame'])
            focus.click()
            await Promise.resolve()
            expect(picking.runs).toEqual(['frame'])
            // a change of a key only: the buttons stay (a hover or a focus is kept), the tooltip has the new key
            const hide = el.find('isp-action')[1]
            viewer.actions.setShortcut('picking.toggleVisibility', 'KeyV')
            expect(el.find('isp-action')[1]).toBe(hide)
            expect(hide.title).toBe('Hide or show (V)')
        } finally {
            unregister()
            vi.unstubAllGlobals()
        }
    })

    test('a mesh with more materials has a list of them', () => {
        const {el, ui} = setup()
        const m1 = new PhysicalMaterial({name: 'Gold'})
        const m2 = new PhysicalMaterial({name: 'Stone'})
        picking.select(mesh(m1, m2))
        el.find('isp-tab')[1].click()
        const list = el.find('isp-materials')[0]
        expect(list.style.display).toBe('')
        expect(list.children.map(o => o.textContent)).toEqual(['Gold', 'Stone'])
        list.value = '1'
        list.fire('change')
        expect(ui.shown.at(-1)).toBe(m2.uiConfig)
    })

    test('the Object tab has a card for each material, with a small preview and the name; a click opens the Material tab on it', () => {
        const {inspector, el, ui, tabs} = setup()
        const m1 = new PhysicalMaterial({name: 'Gold'})
        const m2 = new PhysicalMaterial()
        picking.select(mesh(m1, m2))
        const cards = () => el.find('isp-card')
        expect(cards().map(c => c.find('isp-card-name')[0].textContent)).toEqual(['Gold', m2.type + ' 2'])
        // a material with no name shows its type as the name, alone
        expect(cards().map(c => c.classList.contains('isp-card-plain'))).toEqual([false, true])
        expect(requests.map(r => [r.material, r.options.size, r.options.shape])).toEqual([[m1, 64, 'sphere'], [m2, 64, 'sphere']])
        // a change of a material (an edit, an undo) asks for its card preview again, only for that card
        let n0 = requests.length
        ;(m2 as any).setDirty()
        expect(requests.slice(n0).map(r => [r.material, r.options.size])).toEqual([[m2, 64]])
        cards()[1].click()
        expect(tabs()).toEqual(['Object', 'Material*', 'Geometry'])
        // the cards are gone: no card preview on a change (the large preview asks, it shows now)
        n0 = requests.length
        ;(m1 as any).setDirty()
        expect(requests.length).toBe(n0)
        expect(ui.shown.at(-1)).toBe(m2.uiConfig)
        // the Material tab has no cards
        expect(el.find('isp-cards')[0].style.display).toBe('none')
        expect(cards()).toHaveLength(0)
        // turned off: no previews for the cards
        el.find('isp-tab')[0].click()
        const n = requests.length
        inspector.enabled = false
        expect(requests.length).toBe(n)
        inspector.enabled = true
        expect(requests.length).toBe(n + 2)
        // no material (a selected texture or geometry): no cards
        picking.select(undefined)
        expect(el.find('isp-cards')[0].style.display).toBe('none')
    })

    test('a right-click or a long press on a setting offers Reset to default when the value is not the default of its class', async() => {
        const {inspector, el, ui} = setup()
        const menus: Record<string, () => void>[] = []
        ;(inspector as any)._showMenu = (items: Record<string, () => void>) => menus.push(items)
        const mat = new PhysicalMaterial()
        // a row of the renderer for each setting: the element of its binding (uiRef), with a label inside
        const row = () => {
            const r = new FakeElement('div')
            r.className = 'tp-lblv'
            r.appendChild(new FakeElement('div')).className = 'tp-lblv_l'
            return r
        }
        const roughRow = row(), colorRow = row(), nestedRow = row(), listRow = row(), otherRow = row()
        const rough = {type: 'slider', property: [mat, 'roughness'], uiRef: {controller_: {view: {element: roughRow}}}}
        const color = {type: 'color', property: () => [mat, 'color'], uiRef: {controller_: {view: {element: colorRow}}}}
        class NeedsArgs {
            size: number
            constructor(size: number) {
                if (size === undefined) throw new Error('size')
                this.size = size
            }
        }
        const odd = new NeedsArgs(3)
        const nested = {type: 'number', property: [odd, 'size'], uiRef: {controller_: {view: {element: nestedRow}}}}
        class WithList {
            list = [1]
        }
        const listed = Object.assign(new WithList(), {list: [2]})
        const list = {type: 'input', property: [listed, 'list'], uiRef: {controller_: {view: {element: listRow}}}}
        ;(mat as any).uiConfig = {type: 'folder', label: 'Material', children: [rough, color, () => ({type: 'folder', children: [nested, list]})]}
        picking.select(mesh(mat))
        el.find('isp-tab')[1].click()
        const body = el.find('isp-body')[0]
        const rightClick = (target: FakeElement) => {
            const preventDefault = vi.fn()
            body.fire('contextmenu', {target, clientX: 10, clientY: 20, preventDefault})
            return preventDefault.mock.calls.length > 0
        }
        // the default value: no menu, and the menu of the browser is not stopped
        expect(mat.roughness).toBe(1)
        expect(rightClick(roughRow.children[0])).toBe(false)
        expect(menus).toHaveLength(0)
        mat.roughness = 0.3
        expect(rightClick(roughRow.children[0])).toBe(true)
        expect(Object.keys(menus[0])).toEqual(['Reset to default'])
        menus[0]['Reset to default']()
        await Promise.resolve()
        // through the renderer: undo and onChange
        expect(ui.methods.setValue).toHaveBeenLastCalledWith(rough, 1, {last: true}, true, true)
        expect(mat.roughness).toBe(1)
        // an object value: a copy of the default, not the default object
        mat.color.set(0xff0000)
        expect(rightClick(colorRow)).toBe(true)
        menus[1]['Reset to default']()
        await Promise.resolve()
        expect(mat.color.getHex()).toBe(0xffffff)
        expect(ui.methods.setValue.mock.lastCall![1]).not.toBe((InspectorPlugin as any)._defaults.get(PhysicalMaterial).color)
        // a disabled or read-only setting (the uuid) has no menu, though its value differs from a new object's
        ;(rough as any).disabled = () => true
        mat.roughness = 0.4
        expect(rightClick(roughRow)).toBe(false)
        delete (rough as any).disabled
        ;(rough as any).readOnly = true
        expect(rightClick(roughRow)).toBe(false)
        delete (rough as any).readOnly
        mat.roughness = 1
        // a class that needs arguments has no default, nor an object value that has no clone (the reset would put the
        // object of the cached default into the target); a row that is not a setting has no menu
        expect(rightClick(nestedRow)).toBe(false)
        expect(rightClick(listRow)).toBe(false)
        expect(rightClick(otherRow)).toBe(false)
        expect(menus).toHaveLength(2)
        // a long press on a touch screen, not a drag
        vi.useFakeTimers()
        try {
            mat.roughness = 0.5
            body.fire('pointerdown', {target: roughRow, pointerType: 'touch', clientX: 0, clientY: 0})
            body.fire('pointermove', {clientX: 20, clientY: 0})
            vi.advanceTimersByTime(InspectorPlugin.LongPressTime)
            expect(menus).toHaveLength(2)
            body.fire('pointerdown', {target: roughRow, pointerType: 'touch', clientX: 0, clientY: 0})
            vi.advanceTimersByTime(InspectorPlugin.LongPressTime)
            expect(menus).toHaveLength(3)
            // a mouse press is not a long press
            body.fire('pointerdown', {target: roughRow, pointerType: 'mouse', clientX: 0, clientY: 0})
            vi.advanceTimersByTime(InspectorPlugin.LongPressTime)
            expect(menus).toHaveLength(3)
        } finally {
            vi.useRealTimers()
        }
    })

    test('the search shows the settings whose name has the text, and the folders whose title has it; Escape clears it', () => {
        const {el, inspector} = setup()
        picking.select(mesh(new PhysicalMaterial()))
        // the rows that the renderer builds in the body: settings (a label, or a button title) and folders (a title)
        const node = (cls: string, text = '', ...children: FakeElement[]) => {
            const n = new FakeElement('div')
            n.className = cls
            n.textContent = text
            children.forEach(c => n.appendChild(c))
            return n
        }
        const setting = (label: string) => node('tp-lblv', '', node('tp-lblv_l', label))
        const button = (title: string) => node('tp-lblv', '', node('tp-lblv_l'), node('tp-btnv', '', node('tp-btnv_t', title)))
        const folder = (title: string, ...rows: FakeElement[]) => node('tp-fldv', '', node('tp-fldv_b', '', node('tp-fldv_t', title)), node('tp-fldv_c', '', ...rows))
        const body = el.find('isp-body')[0]
        const position = setting('Position'), scale = setting('Scale'), focus = button('Focus')
        const color = setting('Color'), shadowsBias = setting('Bias')
        const shadows = folder('Shadows', shadowsBias)
        const render = folder('Render', color, shadows)
        body.appendChild(node('tp-rotv', '', node('tp-rotv_c', '', focus, position, scale, render)))
        const search = el.find('isp-search-input')[0]
        const missing = () => [position, scale, focus, color, shadowsBias, shadows, render].filter(r => r.classList.contains('isp-miss')).length
        const type = (text: string) => {
            search.value = text
            search.fire('input')
        }
        type('sc')
        expect([position, scale, render].map(r => r.classList.contains('isp-miss'))).toEqual([true, false, true])
        expect(body.classList.contains('isp-searching')).toBe(true)
        // a setting in a nested folder: the folders around it show
        type(' BIAS ')
        expect([render, shadows, shadowsBias, color].map(r => r.classList.contains('isp-miss'))).toEqual([false, false, false, true])
        // a folder title: all its settings
        type('render')
        expect([render, shadows, shadowsBias, color, position].map(r => r.classList.contains('isp-miss'))).toEqual([false, false, false, false, true])
        // a button title
        type('focus')
        expect(focus.classList.contains('isp-miss')).toBe(false)
        expect(el.find('isp-empty').filter(e => e.textContent.startsWith('No settings'))[0].style.display).toBe('none')
        type('nothing like it')
        expect(el.find('isp-empty').filter(e => e.textContent.startsWith('No settings'))[0].style.display).toBe('')
        // a new selection keeps the search
        picking.select(mesh(new PhysicalMaterial()))
        expect(missing()).toBe(7)
        // the clear button empties it and keeps the focus in the field
        const clear = el.find('isp-search-clear')[0]
        expect([clear.getAttribute('aria-label'), clear.type]).toEqual(['Clear the search', 'button'])
        clear.fire('click')
        expect([search.value, missing(), body.classList.contains('isp-searching'), search.focused]).toEqual(['', 0, false, true])
        type('nothing like it')
        // Escape clears it, and does not reach the PickingPlugin (which clears the selection)
        const stopPropagation = vi.fn()
        search.fire('keydown', {key: 'Escape', stopPropagation})
        expect(search.value).toBe('')
        expect(stopPropagation).toHaveBeenCalled()
        expect(missing()).toBe(0)
        expect(body.classList.contains('isp-searching')).toBe(false)
        // with no text, Escape goes on to the PickingPlugin
        search.fire('keydown', {key: 'Escape', stopPropagation})
        expect(stopPropagation).toHaveBeenCalledTimes(1)
        // no search: a change of the rows (the observer of the body, a slider that renders) does not walk them
        let reads = 0
        const rows = body.children
        Object.defineProperty(body, 'children', {get: () => (reads++, rows)})
        ;(inspector as any)._applySearch()
        expect(reads).toBe(0)
    })

    test('the material preview is asked for on the Material tab only, with the shape and the view', () => {
        const {inspector, el} = setup()
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        // the Object tab asks only for the small previews of its material cards
        expect(requests.map(r => r.options.size)).toEqual([InspectorPlugin.CardPreviewSize])
        expect(el.find('isp-preview')[0].style.display).toBe('none')
        el.find('isp-tab')[1].click()
        expect(el.find('isp-preview')[0].style.display).toBe('')
        expect(requests.at(-1)!.material).toBe(a.material)
        expect(requests.at(-1)!.options.shape).toBe('sphere')
        inspector.previewShape = 'mesh'
        expect(requests.at(-1)!.options).toMatchObject({shape: 'mesh', geometry: a.geometry})
        // a change of the material asks again
        const n = requests.length;
        (a.material as any).setDirty()
        expect(requests.length).toBe(n + 1)
        // a drag turns the view
        const canvas = el.find('isp-preview-canvas')[0]
        const before = requests.at(-1)!.options.cameraDirection.clone()
        canvas.fire('pointerdown', {button: 0, clientX: 0, clientY: 0, pointerId: 1})
        canvas.fire('pointermove', {clientX: 40, clientY: 0, pointerId: 1})
        expect(requests.at(-1)!.options.cameraDirection.equals(before)).toBe(false)
        // off: the head stays, the preview folds and is not asked for; a click on the head opens it again
        const head = el.find('isp-preview-head')[0]
        expect(head.getAttribute('aria-expanded')).toBe('true')
        const k = requests.length
        head.click()
        expect(inspector.preview).toBe(false)
        expect(el.find('isp-preview')[0].style.display).toBe('')
        expect(el.find('isp-preview-body')[0].style.display).toBe('none')
        expect(head.getAttribute('aria-expanded')).toBe('false')
        expect(requests.length).toBe(k)
        ;(a.material as any).setDirty() // no preview to refresh
        expect(requests.length).toBe(k)
        head.click()
        expect(inspector.preview).toBe(true)
        expect(el.find('isp-preview-body')[0].style.display).toBe('')
        expect(requests.length).toBe(k + 1)
        // the Object tab has no preview and no head
        el.find('isp-tab')[0].click()
        expect(el.find('isp-preview')[0].style.display).toBe('none')
    })

    test('asks for the preview again when the lighting of the viewer changes, not on other updates', () => {
        const {el, viewer} = setup()
        picking.select(mesh(new PhysicalMaterial()))
        el.find('isp-tab')[1].click()
        const n = requests.length
        viewer.dispatchEvent({type: 'update'}) // a camera move: the same settings
        expect(requests.length).toBe(n)
        viewer.scene.environmentIntensity = 2
        viewer.dispatchEvent({type: 'update'})
        expect(requests.length).toBe(n + 1)
        // the Object tab: no large preview to refresh, but the material cards ask again, once per change
        el.find('isp-tab')[0].click()
        const m = requests.length
        viewer.dispatchEvent({type: 'update'})
        expect(requests.length).toBe(m)
        viewer.scene.environmentRotation.y = 1
        viewer.dispatchEvent({type: 'update'})
        expect(requests.slice(m).map(r => r.options.size)).toEqual([InspectorPlugin.CardPreviewSize])
        viewer.dispatchEvent({type: 'update'})
        expect(requests.length).toBe(m + 1)
    })

    test('a change of the selected geometry in place drops the cached previews of its materials and asks again', () => {
        const {el, inspector, viewer} = setup()
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        // an edit on the Geometry tab: the cache is dropped, no preview is shown
        viewer.scene.dispatchEvent({type: 'geometryUpdate', geometry: a.geometry})
        expect(invalidated).toEqual([a.material])
        // the material card asks for a sphere, not the geometry
        expect(requests.map(r => r.options.size)).toEqual([InspectorPlugin.CardPreviewSize])
        inspector.previewShape = 'mesh'
        el.find('isp-tab')[1].click()
        const n = requests.length
        viewer.scene.dispatchEvent({type: 'geometryUpdate', geometry: a.geometry})
        expect(requests.length).toBe(n + 1)
        // another geometry: nothing
        viewer.scene.dispatchEvent({type: 'geometryUpdate', geometry: new BoxGeometry()})
        expect(invalidated).toHaveLength(2)
        expect(requests.length).toBe(n + 1)
    })

    test('turns off the selection UI of the PickingPlugin while it is added, and puts it back', () => {
        const {inspector, viewer, ui} = setup()
        expect(picking.selectionUi).toBe(false)
        expect(ui.added).toBe(true)
        picking.select(mesh(new PhysicalMaterial()))
        // a uiConfig renders in one UI at a time: the inspector lets go of the settings before the PickingPlugin shows them
        let shownThen: any[] = []
        let on = picking.selectionUi
        Object.defineProperty(picking, 'selectionUi', {get: () => on, set: v => {
            on = v
            shownThen = [...ui.shown]
        }})
        inspector.onRemove(viewer as any)
        expect([picking.selectionUi, shownThen]).toEqual([true, []])
        expect(ui.disposed).toBe(true)
    })

    test('out of the page (the classic layout), the PickingPlugin shows the settings of the selection; back in the page, the inspector does', () => {
        const {el, ui, viewer} = setup()
        el.isConnected = false
        const a = mesh(new PhysicalMaterial())
        picking.select(a)
        // the inspector lets go of the settings, the PickingPlugin shows them
        expect([ui.shown, picking.selectionUi]).toEqual([[], true])
        // the layout changes: the canvas resizes, the viewer sends update
        el.isConnected = true
        viewer.dispatchEvent({type: 'update'})
        expect(picking.selectionUi).toBe(false)
        expect(ui.shown.at(-1)).toBe(a.uiConfig)
        el.isConnected = false
        viewer.dispatchEvent({type: 'update'})
        expect([ui.shown, picking.selectionUi]).toEqual([[], true])
    })

    test('enabled sends enabledChange and hides the panel', () => {
        const {inspector, el} = setup()
        const events: boolean[] = []
        inspector.addEventListener('enabledChange', e => events.push(e.enabled))
        inspector.enabled = false
        expect(el.style.display).toBe('none')
        inspector.enabled = true
        expect(events).toEqual([false, true])
    })
})

describe('InspectorPlugin.css', () => {
    test('the inspector scrolls as one column, so in a short area the settings under the preview stay reachable', async() => {
        const {readFileSync} = await import('node:fs')
        const css = readFileSync(new URL('../../plugins/tweakpane-editor/src/InspectorPlugin.css', import.meta.url), 'utf8')
        const rule = (sel: string) => css.match(new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}'))?.[1] ?? ''
        expect(rule('.isp-root')).toMatch(/overflow-y:\s*auto/)
        // the settings do not scroll on their own (they would shrink to nothing under the head and the preview)
        expect(rule('.isp-body')).not.toMatch(/overflow-y:\s*auto/)
        expect(rule('.isp-body')).toMatch(/flex:\s*none/)
    })

    test('the tab bar, the search field and the font are the ones of the Layers panel (the same sizes)', async() => {
        const {readFileSync} = await import('node:fs')
        const read = (f: string) => readFileSync(new URL('../../plugins/tweakpane-editor/src/' + f, import.meta.url), 'utf8')
        const isp = read('InspectorPlugin.css'), lyp = read('LayersPanelPlugin.css')
        // the declarations of a rule, without the colours (each panel takes them from its own variables)
        const sizes = (css: string, sel: string) => {
            // the rule of the selector alone, at the start of a line (not a longer selector that ends with it)
            const body = css.match(new RegExp('(?:^|\\n)' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'))?.[1] ?? ''
            return body.replace(/\/\*[\s\S]*?\*\//g, '').split(';').map(d => d.trim().replace(/\s+/g, ' ')).filter(d => d && !/^(color|background|box-shadow)\s*:/.test(d)).sort()
        }
        for (const part of ['-tabs', '-tab', '-tab.$-on', '-search', '-search-icon', '-search-input', '-search-clear']) {
            const [a, b] = ['isp', 'lyp'].map(p => '.' + p + part.replace('$', p))
            expect(sizes(isp, a), a).toEqual(sizes(lyp, b))
            expect(sizes(isp, a).length, a).toBeGreaterThan(0)
        }
        const font = (css: string, sel: string) => sizes(css, sel).find(d => d.startsWith('font:'))
        expect(font(isp, '.isp-root')).toBe(font(lyp, '.lyp-root'))
        // no larger text in the search field or larger action buttons on a touch screen: the sizes of the Layers search
        // and of the buttons of the bar over the canvas
        expect(isp).not.toMatch(/pointer:\s*coarse/)
        // the clear button shows only while the field has text, in both
        for (const [css, p] of [[isp, 'isp'], [lyp, 'lyp']]) expect(sizes(css, `.${p}-search-input:placeholder-shown + .${p}-search-clear`)).toEqual(['display: none'])
    })

    test('while the search has text, the rows that do not match hide and the closed folders open', async() => {
        const {readFileSync} = await import('node:fs')
        const css = readFileSync(new URL('../../plugins/tweakpane-editor/src/InspectorPlugin.css', import.meta.url), 'utf8')
        const rule = (sel: string) => css.match(new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}'))?.[1] ?? ''
        expect(rule('.isp-searching .isp-miss')).toMatch(/display:\s*none\s*!important/)
        // Tweakpane: a closed folder has display: none on its content, and a height set inline
        expect(rule('.isp-searching .tp-fldv_c')).toMatch(/display:\s*block\s*!important/)
        expect(rule('.isp-searching .tp-fldv_c')).toMatch(/height:\s*auto\s*!important/)
    })
})

describe('PickingPlugin.selectionUi', () => {
    test('off: the UI of the plugin shows only the picking settings, not the selection', () => {
        const p = new PickingPlugin()
        const a = mesh(new PhysicalMaterial())
        const settings = (p.uiConfig.children as any[]).length - 1 // without the prompt
        p.refreshUiChildren(a)
        expect(p.uiConfig.children).toContain(a.uiConfig)
        p.selectionUi = false
        p.refreshUiChildren(a)
        expect(p.uiConfig.children).not.toContain(a.uiConfig)
        expect((p.uiConfig.children as any[]).length).toBe(settings)
        p.refreshUiChildren(undefined) // no prompt to select an object either
        expect((p.uiConfig.children as any[]).length).toBe(settings)
    })
})
