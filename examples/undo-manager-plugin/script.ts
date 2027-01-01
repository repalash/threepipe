import {
    _testFinish,
    _testStart,
    Color,
    htmlDialogWrapper,
    IDialogToast,
    JSUndoManagerChangeEvent,
    JSUndoManagerCommand,
    LoadingScreenPlugin,
    ThreeViewer,
    UndoManagerPlugin,
} from 'threepipe'
import {createExampleCard, viewerActionButton} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    plugins: [new LoadingScreenPlugin({preset: 'Paper'}), UndoManagerPlugin],
})

type Kind = 'change' | 'undo' | 'redo'

/** A step of the example: the background color it sets, and what it is doing now */
interface Step {
    id: number
    uid: string
    from: string // the color before it: read when the change runs, after the steps before it
    to: string
    slow: number // seconds; 0 for a fast step
    status: '' | Kind | `waiting ${Kind}`
    since: number
    done: boolean // the change has run once
    justRan: boolean
}

async function init() {
    // The busy toast shows through viewer.dialog. The UI plugins set the HTML dialog; this example has none, so it sets
    // it, wrapped to log each toast of UndoManagerPlugin (its `source`) when it shows and when it closes.
    let toastNow = ''
    ThreeViewer.Dialog = {...htmlDialogWrapper, toast: (message, options) => {
        const toast = htmlDialogWrapper.toast?.(message, options)
        if (options?.source !== UndoManagerPlugin.PluginType || !toast) return toast
        toastNow = message
        log(`toast shows "${message}"`, 'toast')
        // the plugin changes the text of the open toast with update() (a count that goes down), and closes it at the end
        const handle: IDialogToast = {
            close: () => {
                toastNow = ''
                log('toast closes', 'toast')
                toast.close()
            },
            update: toast.update && ((text: string) => {
                toastNow = text
                log(`toast says "${text}"`, 'toast')
                toast.update!(text)
            }),
        }
        return handle
    }}

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    await viewer.load('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {autoCenter: true, autoScale: true})

    const plugin = viewer.getPlugin(UndoManagerPlugin)!
    const manager = plugin.undoManager!

    // ---- the steps ----
    const colors = ['#ff6b6b', '#4dabf7', '#51cf66', '#fcc419', '#cc5de8', '#ff922b']
    let nextColor = 0
    let nextId = 1
    const steps = new Map<string, Step>()
    const stepOf = (command?: JSUndoManagerCommand) => command && steps.get((command as {uid?: string}).uid ?? '')
    const background = () => '#' + (viewer.scene.backgroundColor?.getHexString() ?? 'ffffff')
    const setBackground = (color: string | Color) => viewer.scene.setBackgroundColor(color)
    const params = {slow: 1.5}

    // a step that ran in this tick: the undo or redo event that comes right after it is not one that waits
    const ran = (step: Step) => {
        step.justRan = true
        queueMicrotask(() => step.justRan = false)
    }
    const newStep = (slow: number): Step => {
        const id = nextId++
        const step: Step = {id, uid: 'example-step-' + id, from: '', to: colors[nextColor++ % colors.length], slow, status: '', since: 0, done: false, justRan: false}
        steps.set(step.uid, step)
        return step
    }
    // the change runs as the step's first redo: the next ones are its redos
    const kindOf = (step: Step, kind: 'undo' | 'redo'): Kind => {
        if (kind === 'undo') return 'undo'
        if (step.done) return 'redo'
        step.done = true
        step.from = background()
        return 'change'
    }

    // A slow step: the change, its undo and its redo each take `slow` seconds, fading the background to its color, like
    // a step that loads a file or waits for frames. They return a promise, so the manager runs them one after the other.
    const runSlow = async(step: Step, which: 'undo' | 'redo') => {
        const kind = kindOf(step, which)
        const color = kind === 'undo' ? step.from : step.to
        ran(step)
        step.status = kind
        step.since = performance.now()
        log(`#${step.id} ${kind} starts: ${background()} → ${color} in ${step.slow} s`, 'step')
        update()
        const from = viewer.scene.backgroundColor?.clone() ?? new Color('#ffffff')
        const to = new Color(color)
        await new Promise<void>(resolve => {
            const frame = () => {
                const t = Math.min(1, (performance.now() - step.since) / (step.slow * 1000))
                setBackground(from.clone().lerp(to, t))
                if (t < 1) requestAnimationFrame(frame)
                else resolve()
            }
            requestAnimationFrame(frame)
        })
        setBackground(color)
        step.status = ''
        log(`#${step.id} ${kind} ends after ${((performance.now() - step.since) / 1000).toFixed(2)} s, background ${color}`, 'step')
        update()
    }
    // undoManager.execute() records the step and runs it as its first redo, in the queue: after the steps still
    // running, and counted in pending while it runs
    const slowChange = () => {
        const step = newStep(params.slow)
        log(`slow change #${step.id} (to ${step.to}, ${step.slow} s)`, 'user')
        manager.execute({uid: step.uid, undo: () => runSlow(step, 'undo'), redo: () => runSlow(step, 'redo')} as JSUndoManagerCommand)
    }
    // A fast step: its change, undo and redo are done when they return (no promise), so it counts as pending only
    // while it waits behind a slow one
    const fastChange = () => {
        const step = newStep(0)
        log(`fast change #${step.id} (to ${step.to})`, 'user')
        const once = (which: 'undo' | 'redo') => () => {
            const kind = kindOf(step, which)
            const color = kind === 'undo' ? step.from : step.to
            ran(step)
            step.status = ''
            setBackground(color)
            log(`#${step.id} ${kind} runs, done at once, background ${color}`, 'step')
            update()
        }
        manager.execute({uid: step.uid, undo: once('undo'), redo: once('redo')} as JSUndoManagerCommand)
    }

    // ---- what the manager says ----
    let settled = 'yes'
    let watching = false
    const watchSettled = () => {
        if (watching) return
        watching = true
        settled = 'no, waiting'
        const since = performance.now()
        // settled() resolves when the commands started until now have finished; more may have started meanwhile
        const loop = (): Promise<void> => manager.settled().then(() => {
            if (manager.pending) return loop()
            watching = false
            settled = 'yes'
            log(`settled() resolves after ${((performance.now() - since) / 1000).toFixed(2)} s`, 'state')
            update()
        })
        void loop()
    }
    manager.addChangeListener((e: JSUndoManagerChangeEvent) => {
        const step = stepOf(e.command)
        if (e.action === 'pending') {
            log(`event pending: pending = ${manager.pending}`, 'event')
            if (manager.pending) watchSettled()
        } else {
            log(`event ${e.action}${step ? ' #' + step.id : ''} (pointer ${manager.sp}, size ${manager.stack.length})`, 'event')
            // a change, undo or redo of a step that is not running yet waits behind the one running
            if (step && !step.status && !step.justRan) {
                if (e.action === 'record') step.status = 'waiting change'
                else if (e.action === 'undo' || e.action === 'redo') step.status = `waiting ${e.action}`
            }
        }
        update()
    })
    // the color of the step at the pointer: what the background shows once nothing runs
    const stackColor = () => manager.sp >= 0 ? stepOf(manager.stack[manager.sp])?.to ?? '?' : '#ffffff'
    const busy = () => [...steps.values()].some(s => s.status)

    // ---- the card ----
    const stack = document.getElementById('undo-stack')!
    const card = createExampleCard(viewer, {
        description: [
            'A slow change fades the background to a new color in 1.5 s, like a step that loads a file; so do its undo and redo. Make two slow changes, then Undo twice: each step waits for the one before it, and after 0.3 s a toast says what runs ("Working…", "Undoing… (1 more waiting)").',
            'The panel on the right shows the undo stack and every event of the manager. A fast change is undone at once, with no toast.',
        ],
        actions: [
            {type: 'folder', label: 'Make a change', children: [
                {type: 'button', label: 'Slow change', icon: 'timer', value: slowChange},
                {type: 'button', label: 'Fast change', icon: 'palette', value: fastChange},
                {type: 'slider', label: 'Slow step (s)', bounds: [0.2, 5], stepSize: 0.1, property: [params, 'slow']},
            ]},
            {type: 'folder', label: 'History', children: [
                ...viewerActionButton(viewer, 'undo'),
                ...viewerActionButton(viewer, 'redo'),
                {type: 'button', label: 'Undo twice', icon: 'undo-2', value: () => { log('undo twice, in the same click', 'user'); plugin.undo(); plugin.undo() }},
                {type: 'button', label: 'Redo twice', icon: 'redo-2', value: () => { log('redo twice, in the same click', 'user'); plugin.redo(); plugin.redo() }},
            ]},
            {type: 'folder', label: 'Busy toast', children: [
                {type: 'checkbox', label: 'Show the busy toast', property: [plugin, 'busyToast']},
                {type: 'slider', label: 'Delay (ms)', bounds: [0, 2000], stepSize: 50, property: [plugin, 'busyToastDelay']},
            ]},
            {type: 'folder', label: 'State', children: [
                {type: 'monitor', label: 'pending', getValue: () => String(manager.pending)},
                {type: 'monitor', label: 'settled()', getValue: () => settled},
                {type: 'monitor', label: 'Toast', getValue: () => toastNow || 'none'},
                {type: 'monitor', label: 'Background', getValue: () => background()},
                {type: 'monitor', label: 'The stack says', getValue: () => busy() ? stackColor() + ' (a step runs)' : stackColor() + (stackColor() === background() ? ' ✓' : ' ✗')},
            ]},
        ],
    })

    // ---- the stack and the log ----
    const logElement = document.getElementById('undo-log')!
    let t0 = performance.now()
    function log(text: string, kind: 'user' | 'event' | 'step' | 'toast' | 'state') {
        const row = document.createElement('div')
        row.className = kind
        const time = document.createElement('span')
        time.className = 'time'
        time.textContent = '+' + ((performance.now() - t0) / 1000).toFixed(3) + 's '
        row.append(time, text)
        logElement.appendChild(row)
        while (logElement.childElementCount > 200) logElement.firstElementChild!.remove()
        logElement.scrollTop = logElement.scrollHeight
    }
    document.getElementById('undo-log-clear')!.addEventListener('click', () => {
        logElement.replaceChildren()
        t0 = performance.now()
    })

    function update() {
        const rows: HTMLElement[] = []
        // newest on top; -1 is the start, before the first step
        for (let i = manager.stack.length - 1; i >= -1; i--) {
            const li = document.createElement('li')
            li.classList.toggle('pointer', i === manager.sp)
            const step = i >= 0 ? stepOf(manager.stack[i]) : undefined
            const swatch = document.createElement('span')
            swatch.className = 'swatch'
            swatch.style.background = i < 0 ? '#ffffff' : step?.to ?? '#888'
            const name = document.createElement('span')
            name.className = 'name'
            name.textContent = i < 0 ? 'start (white)' : step ? `#${step.id} ${step.slow ? `slow (${step.slow} s)` : 'fast'}` : 'a step'
            li.append(swatch, name)
            if (i >= 0) {
                li.classList.toggle('undone', i > manager.sp)
                const badge = document.createElement('span')
                badge.className = 'badge'
                if (step?.status === 'change' || step?.status === 'undo' || step?.status === 'redo') {
                    badge.classList.add('running')
                    badge.textContent = `${step.status} ${((performance.now() - step.since) / 1000).toFixed(1)} / ${step.slow} s`
                } else if (step?.status) {
                    badge.classList.add('waiting')
                    badge.textContent = step.status
                } else badge.textContent = i > manager.sp ? 'undone' : 'done'
                li.appendChild(badge)
            }
            rows.push(li)
        }
        stack.replaceChildren(...rows)
        card.form?.refresh()
    }
    // the time of the running steps
    setInterval(() => {
        if ([...steps.values()].some(s => s.status === 'change' || s.status === 'undo' || s.status === 'redo')) update()
    }, 100)

    setBackground('#ffffff')
    update()
    log('ready', 'state')
}

_testStart()
init().finally(_testFinish)
