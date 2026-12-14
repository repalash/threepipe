// This example inside an AI chat that shows MCP Apps (claude.ai), through agent-socket's app mode: the app's manifest
// names this file (built to chat-app.js) as its script, and the relay's loader page runs it as a classic script, after
// agent-socket's runtime. The loader page is not index.html, so this does what index.html's head does: it reads
// index.html's import map and stylesheets (the fonts), with their URLs resolved against index.html, adds them to the
// page, then runs ./script.js as a module. There it finds `window.AgentSocketLoader` and waits for Open on the card.
(() => {
    const self = document.currentScript as HTMLScriptElement | null
    if (!self?.src) throw new Error('chat-app.js runs from a <script src>')
    const page = new URL('./index.html', self.src)
    const fail = (e: unknown) => {
        console.error('chat-app: could not start the example', e)
        const boot = document.getElementById('as-boot')
        if (boot) boot.textContent = 'The editor could not load: ' + String((e as Error)?.message ?? e)
    }
    fetch(page).then(r => {
        if (!r.ok) throw new Error(`${page.href}: ${r.status}`)
        return r.text()
    }).then(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const mapText = doc.querySelector('script[type="importmap"]')?.textContent
        if (!mapText) throw new Error('index.html has no import map')
        const imports: Record<string, string> = JSON.parse(mapText).imports ?? {}
        // keys that are relative URLs (./x, ../x) and every value are URLs relative to index.html
        const abs = (u: string) => /^\.{1,2}\//.test(u) ? new URL(u, page).href : u
        const resolved = Object.fromEntries(Object.entries(imports).map(([k, v]) => [abs(k), new URL(v, page).href]))
        const map = document.createElement('script')
        map.type = 'importmap'
        map.textContent = JSON.stringify({imports: resolved})
        document.head.appendChild(map)
        for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))) {
            const l = document.createElement('link')
            l.rel = 'stylesheet'
            l.href = new URL(link.getAttribute('href')!, page).href
            document.head.appendChild(l)
        }
        const main = document.createElement('script')
        main.type = 'module'
        main.src = new URL('./script.js', self.src).href
        main.onerror = fail
        document.head.appendChild(main)
    }).catch(fail)
})()
