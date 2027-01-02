import type {AgentPlayer} from './AgentPlayer'

// The window to connect with. Its styles come with this file, a page has to add nothing.

const STYLE = `
#agent-player { position: fixed; z-index: 58; left: 50%; top: 50%; translate: -50% -50%; width: min(360px, calc(100vw - 24px)); box-sizing: border-box; background: #fffdf6; color: #23202c; border-radius: 18px; padding: 16px 18px 18px; box-shadow: 0 12px 50px #0006; font: 500 15px/1.4 system-ui, sans-serif; }
#agent-player[hidden] { display: none; } #agent-player h2 { margin: 0 34px 6px 0; font-size: 20px; } #agent-player p { margin: 0 0 12px; } #agent-player ol { margin: 0 0 12px; padding-left: 18px; color: #5a5568; }
#agent-player textarea { width: 100%; box-sizing: border-box; font: 500 16px/1.35 system-ui, sans-serif; border: 1px solid #d5cfe8; border-radius: 10px; padding: 8px 10px; resize: none; background: #f6f3ff; color: #3b2a92; margin-bottom: 10px; }
#agent-player .big { min-height: 44px; border: 0; border-radius: 12px; padding: 0 18px; margin-right: 8px; background: #6b4fd8; color: #fff; font: 700 15px system-ui, sans-serif; } #agent-player .soft { background: #ebe6fb; color: #3b2a92; }
#agent-player .close { position: absolute; right: 8px; top: 8px; width: 40px; height: 40px; border: 0; background: none; font-size: 18px; color: #5a5568; } #agent-player small { display: block; margin-top: 10px; color: #6d6880; }
`
const safe = (s: string) => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!)

/** The window "Play with an AI": `open()` opens and closes it */
export function agentPanel(friend: AgentPlayer, page: HTMLElement): {open: (on?: boolean) => void, dispose: () => void} {
    const style = document.createElement('style'), box = document.createElement('section')
    style.textContent = STYLE
    document.head.append(style)
    box.id = 'agent-player'
    box.hidden = true
    box.setAttribute('aria-label', 'Play with an AI')
    page.append(box)
    let hasCome = false
    const draw = () => {
        // (it has come: then the window has done its work, and is out of the way)
        if (!friend.calls !== !hasCome) { hasCome = !hasCome; if (hasCome) box.hidden = true }
        const {isOn, calls, name, said, words} = friend
        box.innerHTML = '<button type="button" class="close" data-do="close" aria-label="Close">✕</button>' + (!isOn ?
            '<h2>Play with an AI</h2><p>It sees your game and plays along with a cursor of its own. You tell it in the chat what you want.</p><button type="button" class="big" data-do="connect">Make a link</button><small>The link goes through agentsocket.dev. Whoever has it can play in this tab, until you stop it or close the tab.</small>' :
            calls ? `<h2>${safe(name)} plays with you</h2><ol>${said.slice(0, 6).map(o => `<li>${safe(o)}</li>`).join('')}</ol><button type="button" class="big soft" data-private data-do="stop">Stop</button>` :
                `<h2>Give this to your AI chat</h2><textarea data-private readonly rows="4" aria-label="What to paste into the chat">${safe(words)}</textarea><button type="button" class="big" data-do="copy">Copy</button>${'share' in navigator ? '<button type="button" class="big soft" data-do="share">Send</button>' : ''}<button type="button" class="big soft" data-private data-do="stop">Stop</button>`)
    }
    friend.changed = draw
    draw()
    box.onclick = async e => {
        const b = (e.target as HTMLElement).closest('button'), what = b?.dataset.do
        if (!b || !what) return
        if (what === 'close') box.hidden = true
        else if (what === 'stop') friend.stop()
        else if (what === 'connect') {
            b.textContent = 'One moment…'
            await friend.connect().catch(err => { console.warn('Play with an AI:', err); b.textContent = 'It did not work. Try again' })
        } else if (what === 'share') await navigator.share({text: friend.words}).catch(() => { /* they thought better of it, or the page may not */ })
        else {
            const text = box.querySelector('textarea')!, done = await navigator.clipboard?.writeText(text.value).then(() => true).catch(() => false)
            text.select()
            // eslint-disable-next-line @typescript-eslint/no-deprecated
            b.textContent = done || document.execCommand('copy') ? 'Copied' : 'Copy it by hand'
        }
    }
    return {
        open: on => { box.hidden = on === undefined ? !box.hidden : !on; draw() },
        dispose: () => { friend.changed = () => undefined; box.remove(); style.remove() },
    }
}
