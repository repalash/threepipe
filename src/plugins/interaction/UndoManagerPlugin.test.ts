import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {JSUndoManager} from 'ts-browser-helpers'
import {UndoManagerPlugin} from './UndoManagerPlugin'
import {ViewerActions} from '../../viewer/ViewerActions'

/** A key press on the window of the node setup (globalThis, with a new event target for each test) */
function press(code: string, target: unknown = null, fields: Partial<KeyboardEvent> = {}) {
    const e = Object.assign(new Event('keydown', {cancelable: true}), {key: code.replace('Key', '').toLowerCase(), code, repeat: false, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...fields})
    if (target) Object.defineProperty(e, 'target', {value: target})
    window.dispatchEvent(e)
    return e
}
/** An element of the page: `closest('input')` finds an input (the text field check) */
const element = (tagName: string, fields: Record<string, unknown> = {}) => {
    const el: any = {tagName, ...fields}
    el.closest = (s: string) => s.split(', ').includes(tagName.toLowerCase()) ? el : null
    return el
}

let unbind: (() => void) | undefined
beforeEach(() => {
    const win = new EventTarget()
    Object.assign(globalThis, {addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: win.dispatchEvent.bind(win)})
})
afterEach(() => {
    unbind?.()
    unbind = undefined
})

/** The plugin with an undo manager, its actions bound without a viewer (a ViewerActions without a viewer: the same rules as in a viewer) */
function setup() {
    const plugin = new UndoManagerPlugin()
    plugin.undoManager = new JSUndoManager({bindHotKeys: false, limit: 10, debug: false})
    const undo = vi.spyOn(plugin, 'undo').mockImplementation(() => undefined)
    const redo = vi.spyOn(plugin, 'redo').mockImplementation(() => undefined)
    unbind = new ViewerActions().register(plugin.actions)
    return {plugin, undo, redo}
}

describe('UndoManagerPlugin actions', () => {
    it('the keys follow the printed letter: on a German keyboard the Z key (at the place of Y) undoes, and the Y key redoes', () => {
        const {undo, redo} = setup()
        press('KeyY', null, {key: 'z'})
        expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 0])
        press('KeyZ', null, {key: 'y'})
        expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 1])
    })

    it('the keys do nothing while the plugin is disabled (disable(key)), as the other actions', () => {
        const {plugin, undo} = setup()
        plugin.disable('test')
        expect(press('KeyZ').defaultPrevented).toBe(false)
        plugin.enable('test')
        press('KeyZ')
        expect(undo).toHaveBeenCalledTimes(1)
    })

    it('Mod+Z undoes; Mod+Shift+Z and Mod+Y redo; a held key repeats', () => {
        const {undo, redo} = setup()
        press('KeyZ')
        press('KeyZ', null, {repeat: true})
        expect(undo).toHaveBeenCalledTimes(2)
        press('KeyZ', null, {shiftKey: true})
        press('KeyY')
        expect(redo).toHaveBeenCalledTimes(2)
    })

    it('leaves a key typed in a text field to the field; a checkbox or a button has no text, so the key undoes', () => {
        const {undo, redo} = setup()
        press('KeyZ', element('INPUT', {type: 'text'}))
        press('KeyZ', element('INPUT', {type: 'number'}))
        press('KeyZ', element('TEXTAREA'))
        press('KeyY', element('DIV', {isContentEditable: true}))
        expect(undo).not.toHaveBeenCalled()
        expect(redo).not.toHaveBeenCalled()
        press('KeyZ', element('INPUT', {type: 'checkbox'}))
        press('KeyZ', element('BUTTON'))
        expect(undo).toHaveBeenCalledTimes(2)
    })

    it('does nothing while the plugin is off', () => {
        const {plugin, undo} = setup()
        plugin.enabled = false
        expect(press('KeyZ').defaultPrevented).toBe(false)
        plugin.enabled = true
        press('KeyZ')
        expect(undo).toHaveBeenCalledTimes(1)
    })
})

/** The plugin with an undo manager and its presets, as `onAdded` sets them up (no viewer, no UI plugin: so not the uiconfig.js presets) */
function withPresets() {
    const p: any = new UndoManagerPlugin()
    p.undoManager = new JSUndoManager({bindHotKeys: false, limit: p.limit, debug: false})
    p._refresh()
    return p
}

describe('UndoManagerPlugin.performAction', () => {
    it('records an action that undoes and redoes with the plugin presets', async() => {
        const p = withPresets()
        const target = {count: 0, add(n: number) {
            this.count += n
            return () => this.count -= n
        }}
        let undoRedo = 0
        await p.performAction(target, target.add, [2], 'add', () => undoRedo++)
        expect(target.count).toBe(2)
        expect(p.undoManager.peek().type).toBe(p.undoCommandTypes.action)

        p.undo()
        await p.undoManager.settled()
        expect(target.count).toBe(0)
        p.redo()
        await p.undoManager.settled()
        expect(target.count).toBe(2)
        expect(undoRedo).toBe(2)
    })
})

describe('UndoManagerPlugin busy toast', () => {
    /** The plugin added to a viewer of the node setup: its dialog keeps the toasts that are open */
    function added() {
        const open: string[] = []
        const toast = vi.fn((message: string, _options?: unknown) => {
            open.push(message)
            return {close: () => { const i = open.indexOf(message); if (i >= 0) open.splice(i, 1) }}
        })
        const target = new EventTarget()
        const viewer: any = {
            debug: false, container: {}, actions: new ViewerActions(), dialog: {toast},
            addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target),
            console: console,
        }
        const plugin = new UndoManagerPlugin()
        plugin.onAdded(viewer)
        const um = plugin.undoManager!
        return {plugin, viewer, um, toast, open}
    }
    /** A step whose undo and redo finish when `finish` is called */
    function slowStep(um: JSUndoManager) {
        const waits: (() => void)[] = []
        const wait = () => new Promise<void>(r => waits.push(r))
        um.record({undo: wait, redo: wait})
        return {finish: () => waits.shift()?.()}
    }

    /** Lets the promises of the steps go on */
    const ticks = async(n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve() }

    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('shows "Undoing…" when a step runs longer than busyToastDelay, and closes it when it is done', async() => {
        const {um, toast, open, plugin, viewer} = added()
        const step = slowStep(um)
        plugin.undo()
        vi.advanceTimersByTime(plugin.busyToastDelay - 1)
        expect(toast).not.toHaveBeenCalled()
        vi.advanceTimersByTime(1)
        expect(open).toEqual(['Undoing…'])
        expect(toast.mock.calls[0][1]).toEqual({duration: 0, container: viewer.container, source: 'UndoManagerPlugin'})
        step.finish()
        await um.settled()
        expect(open).toEqual([])
        plugin.onRemove(viewer)
    })

    it('a step done before busyToastDelay shows nothing; a sync step never does', async() => {
        const {um, toast, plugin, viewer} = added()
        const step = slowStep(um)
        plugin.undo()
        step.finish()
        await um.settled()
        vi.advanceTimersByTime(1000)
        um.record({undo: () => undefined, redo: () => undefined})
        plugin.undo()
        vi.advanceTimersByTime(1000)
        expect(toast).not.toHaveBeenCalled()
        plugin.onRemove(viewer)
    })

    it('says how many more wait, and "Redoing…" when a redo runs', async() => {
        const {um, open, plugin, viewer} = added()
        const a = slowStep(um)
        const b = slowStep(um)
        plugin.undo() // b
        vi.advanceTimersByTime(plugin.busyToastDelay)
        expect(open).toEqual(['Undoing…'])
        plugin.undo() // a, waits
        await Promise.resolve()
        expect(open).toEqual(['Undoing… (1 more waiting)'])
        b.finish()
        await ticks()
        expect(open).toEqual(['Undoing…'])
        plugin.redo() // a again, waits: the undo of a still runs
        await Promise.resolve()
        expect(open).toEqual(['Undoing… (1 more waiting)'])
        a.finish()
        await ticks()
        expect(open).toEqual(['Redoing…']) // the redo of a runs now
        a.finish()
        await um.settled()
        expect(open).toEqual([])
        plugin.onRemove(viewer)
    })

    it('says "Working…" for a slow step that execute() runs, and keeps "Undoing…" when a sync step is recorded meanwhile', async() => {
        const {um, open, plugin, viewer} = added()
        let finish!: () => void
        um.execute({undo: () => undefined, redo: () => new Promise<void>(r => { finish = r })})
        vi.advanceTimersByTime(plugin.busyToastDelay)
        expect(open).toEqual(['Working…'])
        finish()
        await um.settled()
        expect(open).toEqual([])
        const step = slowStep(um)
        plugin.undo()
        vi.advanceTimersByTime(plugin.busyToastDelay)
        expect(open).toEqual(['Undoing…'])
        um.record({undo: () => undefined, redo: () => undefined}) // a sync step: it does not run in the queue
        await Promise.resolve()
        expect(open).toEqual(['Undoing…'])
        step.finish()
        await um.settled()
        expect(open).toEqual([])
        plugin.onRemove(viewer)
    })

    it('names the step that runs now: five undos then two redos say "Undoing…" until the redos run', async() => {
        const {um, open, plugin, viewer} = added()
        const steps = [1, 2, 3, 4, 5].map(() => slowStep(um))
        for (let i = 0; i < 5; i++) plugin.undo()
        plugin.redo()
        plugin.redo()
        vi.advanceTimersByTime(plugin.busyToastDelay)
        await Promise.resolve()
        const seen = [open.join()]
        // each step ends in turn: the undos of 5, 4, 3, 2, 1, then the redos of 1 and 2
        for (const i of [4, 3, 2, 1, 0, 0, 1]) {
            steps[i].finish()
            await ticks()
            seen.push(open.join())
        }
        expect(seen).toEqual([
            'Undoing… (6 more waiting)', 'Undoing… (5 more waiting)', 'Undoing… (4 more waiting)', 'Undoing… (3 more waiting)',
            'Undoing… (2 more waiting)', 'Redoing… (1 more waiting)', 'Redoing…', '',
        ])
        plugin.onRemove(viewer)
    })

    it('updates the open toast in place when its text changes (one toast for the whole run), when the toast can', async() => {
        const {um, toast, plugin, viewer} = added()
        const texts: string[] = []
        let closed = 0
        toast.mockImplementation((message: string) => {
            texts.push(message)
            return {close: () => { closed++ }, update: (m: string) => { texts.push(m) }}
        })
        const a = slowStep(um)
        const b = slowStep(um)
        plugin.undo()
        plugin.undo()
        vi.advanceTimersByTime(plugin.busyToastDelay)
        b.finish()
        await ticks()
        a.finish()
        await um.settled()
        expect(toast).toHaveBeenCalledTimes(1)
        expect(texts).toEqual(['Undoing… (1 more waiting)', 'Undoing…'])
        expect(closed).toBe(1) // once, at the end
        plugin.onRemove(viewer)
    })

    it('busyToast = false shows none; onRemove closes an open one', async() => {
        const {um, toast, open, plugin, viewer} = added()
        plugin.busyToast = false
        slowStep(um)
        plugin.undo()
        vi.advanceTimersByTime(1000)
        expect(toast).not.toHaveBeenCalled()
        plugin.busyToast = true
        slowStep(um)
        plugin.undo() // waits after the first one: the count changes, the timer starts
        vi.advanceTimersByTime(plugin.busyToastDelay)
        expect(open).toEqual(['Undoing… (1 more waiting)'])
        plugin.onRemove(viewer)
        expect(open).toEqual([])
    })
})
