import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {
    ActionUndoCommand,
    AnyFunction,
    getUrlQueryParam,
    IDialogToast,
    JSUndoManager,
    JSUndoManagerChangeEvent,
    onChange,
    PrimitiveVal,
    recordUndoCommand,
    SetValueUndoCommand,
    setValueUndoCommand,
    SetValueUndoCommandProps,
} from 'ts-browser-helpers'
import type {ViewerAction} from '../../viewer/ViewerActions'

/**
 * UndoManagerPlugin is a plugin for ThreeViewer that provides undo/redo functionality.
 * It uses the JSUndoManager(from ts-browser-helpers) library to maintain a common undo/redo history across the viewer and other plugins.
 */
// @uiPanelContainer('Undo Manager')
export class UndoManagerPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'UndoManagerPlugin'

    // @uiToggle()
    @onChange(UndoManagerPlugin.prototype._refresh)
        enabled = true

    undoManager?: JSUndoManager

    @onChange(UndoManagerPlugin.prototype._refresh)
        limit = 1000

    constructor(enabled = true, limit = 1000) {
        super()
        this.enabled = enabled
        this.limit = limit
    }

    /**
     * Undo and Redo as actions (registered in `viewer.actions`, where a UI lists them and the app changes their keys):
     * Mod+Z undoes, Mod+Shift+Z and Mod+Y redo (Mod: Cmd on a Mac, Ctrl on other platforms). The keys are letters, as
     * in other apps: they follow the printed key on any layout (the Z key of a German keyboard is at the place of Y). A
     * held key repeats them. A key typed in a text field is left to the field, for its own text undo; a checkbox or a
     * button has no text, so the key undoes there. The keys do nothing while the plugin is disabled.
     */
    readonly actions: ViewerAction[] = [
        {id: 'undo', label: 'Undo', group: 'Edit', shortcut: 'Mod+Z', repeat: true, enabled: () => !this.isDisabled() && !!this.undoManager, run: () => this.undo()},
        {id: 'redo', label: 'Redo', group: 'Edit', shortcut: ['Mod+Shift+Z', 'Mod+Y'], repeat: true, enabled: () => !this.isDisabled() && !!this.undoManager, run: () => this.redo()},
    ]
    private _unregisterActions?: () => void

    /**
     * Show a toast in the viewer's container while a step is still running after {@link busyToastDelay} ms, like a step
     * that loads a file or waits for a frame: "Undoing…", "Redoing…", or "Working…" for a step that
     * `undoManager.execute()` runs. It says how many more wait after it, and goes away when all of them are done. Steps
     * that are done at once never show it. The toast options have `source: 'UndoManagerPlugin'`, for an app that wraps
     * `toast` (`ThreeViewer.Dialog`) to change or hide it.
     */
    busyToast = true

    /** How long, in ms, a step runs before the {@link busyToast} shows. */
    busyToastDelay = 300

    private _busyTimer?: ReturnType<typeof setTimeout>
    private _busy?: {toast: IDialogToast | void, message: string}
    private _busyUpdate = false
    // What each step in the manager's queue is, in order: the first one runs now and names the toast. The manager runs
    // them one after the other, so a step that ends is the first one.
    private _queue: ('undo' | 'redo' | 'execute')[] = []
    private _lastPending = 0
    private _queued = false

    private _undoChanged = (e: JSUndoManagerChangeEvent) => {
        if (e.action === 'pending') {
            const pending = e.manager.pending
            // a step joined the queue: the 'undo', 'redo' or 'record' (execute) event right after this one says which
            this._queued = pending > this._lastPending
            // steps ended (or the manager was reset): they leave from the front
            if (pending < this._lastPending) this._queue.splice(0, this._lastPending - pending)
            if (!pending) this._queue.length = 0
            this._lastPending = pending
        } else if (e.action === 'undo' || e.action === 'redo' || e.action === 'record') {
            // a step that does not join the queue (a sync one done at once, or record() of a done change) is not in it
            if (this._queued) this._queue.push(e.action === 'record' ? 'execute' : e.action)
            this._queued = false
        } else return
        if (!e.manager.pending) return this._hideBusy()
        if (this._busy) {
            // an undo tells 'pending' then 'undo': one new toast for both, in a microtask
            if (!this._busyUpdate) {
                this._busyUpdate = true
                queueMicrotask(() => {
                    this._busyUpdate = false
                    if (this._busy) this._showBusy()
                })
            }
            return
        }
        if (this._busyTimer === undefined && this.busyToast) this._busyTimer = setTimeout(() => {
            this._busyTimer = undefined
            this._showBusy()
        }, this.busyToastDelay)
    }

    private _showBusy() {
        const pending = this.undoManager?.pending ?? 0
        const viewer = this._viewer
        if (!pending || !viewer || !this.busyToast) return this._hideBusy()
        const message = {undo: 'Undoing', redo: 'Redoing', execute: 'Working'}[this._queue[0] ?? 'undo'] + '…' + (pending > 1 ? ` (${pending - 1} more waiting)` : '')
        if (this._busy?.message === message) return
        // the same toast with the new text, so a count that goes down does not slide in a new toast each time; a toast
        // that cannot change is closed and shown again
        const toast = this._busy?.toast
        if (toast && toast.update) {
            toast.update(message)
            this._busy!.message = message
            return
        }
        toast?.close()
        this._busy = {message, toast: viewer.dialog.toast?.(message, {duration: 0, container: viewer.container, source: UndoManagerPlugin.PluginType})}
    }

    private _hideBusy() {
        clearTimeout(this._busyTimer)
        this._busyTimer = undefined
        this._busy?.toast?.close()
        this._busy = undefined
    }

    undo() {
        this.undoManager?.undo()
    }

    redo() {
        this.undoManager?.redo()
    }

    protected _refresh() {
        if (!this.undoManager) return
        this.undoManager.enabled = this.enabled
        this.undoManager.limit = this.limit
        this.undoManager.options.debug = this._viewer?.debug || this.undoManager.options.debug
        if (this.undoManager) Object.assign(this.undoManager.presets, this.undoPresets)
    }

    toJSON: any = undefined

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // the keys are the actions: the hot keys of JSUndoManager would also act in a text field
        this.undoManager = new JSUndoManager({bindHotKeys: false, limit: this.limit, debug: viewer.debug || getUrlQueryParam('debugUndo') !== null})
        this.undoManager.addChangeListener(this._undoChanged)
        this._refresh()
        this._unregisterActions = viewer.actions.register(this.actions)
    }

    onRemove(viewer: ThreeViewer) {
        this._unregisterActions?.()
        this._unregisterActions = undefined
        this._hideBusy()
        this.undoManager?.dispose()
        this.undoManager = undefined
        super.onRemove(viewer)
    }

    undoEditingWaitTime = 2000 // todo sync time with any ui plugins
    recordUndo(com: SetValueUndoCommand|ActionUndoCommand) {
        return recordUndoCommand(this.undoManager, com, this.undoCommandTypes.setValue, this.undoEditingWaitTime)
    }

    /**
     * Performs an action with undo/redo support.
     * @param targ - the target object to call the action on
     * @param action - a function that returns - 1. an undo function, 2. an object with undo and redo functions (and optional action)
     * @param args - the arguments to pass to the action function
     * @param uid - unique identifier for the command, not really used in actions
     * @param onUndoRedo - optional callback function to be called on undo/redo of the command. Not called on first action execution, only on undo/redo.
     */
    async performAction<T extends AnyFunction>(targ: any|undefined, action: T, args: Parameters<T>, uid: any, onUndoRedo?: (c: ActionUndoCommand)=>void) {
        const ac = ()=> targ === undefined ? action(...args) : action.call(targ, ...args) // if a function is returned, it is treated as undo function
        let res = await ac()
        const undo = typeof res === 'function' ? res : res?.undo?.bind(res)
        const resAction = typeof res !== 'function' ? res?.action?.bind(res) : null
        const redo = typeof res === 'function' ? ac : res?.redo?.bind(res) ?? resAction
        if (typeof resAction === 'function') {
            res = await resAction() // execute the action now. adding await just in case
        }
        if (typeof undo === 'function') {
            this.recordUndo({
                type: this.undoCommandTypes.action,
                uid: uid,
                target: targ,
                undo: undo,
                redo: redo,
                args,
                onUndoRedo,
            })
        }
    }

    /**
     * Sets a value in the target object with undo/redo support.
     * @param binding - a tuple of target object and key to set the value on
     * @param value - the value to set
     * @param props - properties for the undo command, including last, and lastValue(optional)
     * @param uid - unique identifier for the command, used to merge commands
     * @param forceOnChange
     * @param trackUndo - whether to track the undo command or not, defaults to true
     * @param onUndoRedo - optional callback function to be called on undo/redo of the command
     * @returns true if the value was set and the command was recorded, false if the command was not recorded (e.g. if it was not undoable or forceOnChange was false)
     */
    setValue<T extends PrimitiveVal, T1 = any>(binding: [T1, keyof T1], value: T, props: SetValueUndoCommandProps<T>, uid?: any, forceOnChange?: boolean, trackUndo = true, onUndoRedo?: (c: SetValueUndoCommand)=>void) {
        const ev = setValueUndoCommand(this.undoManager, binding, value, props, uid, this.undoCommandTypes.setValue, trackUndo, this.undoEditingWaitTime, true, onUndoRedo)
        if (!ev.undoable && !forceOnChange) return false
        // this.dispatchOnChangeSync({...props, ...ev}) // todo
        return true
    }

    setValues(bindings: [any, keyof any][], defs: any[], v: any[], props: SetValueUndoCommandProps<any>, uid?: any, forceOnChange?: boolean, trackUndo = true, onUndoRedo?: (c: SetValueUndoCommand)=>void) {
        // array proxy for bindings, this is required because undo modifies arrays in place, and it's better as we only update the bindings that are actually changed.
        const proxy = createBindingsProxy(bindings, defs)
        return this.setValue([proxy, 'value'], v, props, uid, forceOnChange, trackUndo, onUndoRedo)
    }


    readonly undoCommandTypes = {
        setValue: 'ThreeViewerUM_set' as const,
        action: 'ThreeViewerUM_action' as const,
    } as const

    undoPresets = {
        [this.undoCommandTypes.setValue]: (c: SetValueUndoCommand)=>{
            const ref = ()=>{
                c.onUndoRedo && c.onUndoRedo(c)
                // c.uid.uiRefresh?.(false)
            }
            return {
                undo: ()=>{
                    if (!c.binding) return
                    this.setValue(c.binding, c.lastVal, c.props, c.uid, undefined, false)
                    // .then(ref)
                    ref()
                },
                redo: ()=>{
                    // console.log('redo', c.val)
                    if (!c.binding) return
                    this.setValue(c.binding, c.val, c.props, c.uid, undefined, false)
                    // .then(ref)
                    ref()
                },
            }
        },
        [this.undoCommandTypes.action]: (c: ActionUndoCommand)=>{
            const ref = ()=>{
                c.onUndoRedo && c.onUndoRedo(c)
            }
            return {
                undo: async()=>{
                    await c.undo.call(c.target, ...c.args)
                    ref()
                },
                redo: async()=>{
                    await c.redo.call(c.target, ...c.args)
                    ref()
                },
            }
        },
    }

}

/**
 * Creates a proxy for an array of bindings, allowing to access and set values in the target objects by editing the value.
 * Useful for updating multiple properties in a single undo/redo command when dragging.
 * @param bindings
 * @param defs
 */
export function createBindingsProxy(bindings: [any, keyof any][], defs: any[]) {
    return {
        p: new Proxy([] as any[], {
            get(_target, p, ...rest): any {
                if (p === 'length') {
                    return bindings.length
                }
                const index = Number(p)
                if (isNaN(index) || index < 0 || index >= bindings.length) {
                    return Reflect.get(Array.prototype, p, ...rest) || Reflect.get(_target, p, ...rest)
                }
                const [target, key] = bindings[index]
                return target?.[key] ?? defs[index]
            },
            set(_target, p, newValue: any, ...rest): boolean {
                const index = Number(p)
                if (isNaN(index) || index < 0 || index >= bindings.length) {
                    return Reflect.set(_target, p, newValue, ...rest)
                }
                const [target, key] = bindings[index]
                if (target) {
                    target[key] = newValue
                    return true
                }
                return false
            },
            // for every etc.
            has(_target, p, ...rest) {
                const index = Number(p)
                if (isNaN(index) || index < 0 || index >= bindings.length) {
                    return Reflect.has(Array.prototype, p, ...rest) || Reflect.has(_target, p, ...rest)
                }
                return true
            },
        }),
        get value() {
            return this.p
        },
        set value(va: any[]) {
            if (bindings.length !== va.length) {
                console.error(`UndoManager - setValues: bindings length (${bindings.length}) does not match value length (${va.length})`)
            }
            for (let i = 0; i < Math.min(va.length, bindings.length); i++) {
                this.p[i] = va[i]
            }
        },
    }
}
