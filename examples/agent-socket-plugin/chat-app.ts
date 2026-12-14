// This example inside an AI chat that shows MCP Apps (claude.ai), through agent-socket's app mode: the app's manifest
// names this file (built to chat-app.js) as its script, and the relay's loader page runs it as a classic script, after
// agent-socket's runtime. It maps the packages the way index.html does, from the same folders next to it
// (dist/, plugins/*/dist/), then runs ./script.js as a module: there it finds `window.AgentSocketLoader` and waits
// for Open on the app's card.
(() => {
    const self = document.currentScript as HTMLScriptElement | null
    if (!self?.src) throw new Error('chat-app.js runs from a <script src>')
    const root = new URL('../../', self.src).href
    const map = document.createElement('script')
    map.type = 'importmap'
    map.textContent = JSON.stringify({imports: {
        'three': root + 'dist/index.mjs',
        'threepipe': root + 'dist/index.mjs',
        '@threepipe/plugin-tweakpane': root + 'plugins/tweakpane/dist/index.mjs',
        '@threepipe/plugin-agent-socket': root + 'plugins/agent-socket/dist/index.mjs',
    }})
    document.head.appendChild(map)
    const main = document.createElement('script')
    main.type = 'module'
    main.src = new URL('./script.js', self.src).href
    document.head.appendChild(main)
})()
