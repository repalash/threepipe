---
prev:
    text: '@threepipe/plugin-cloud'
    link: './plugin-cloud'

aside: false
---

# @threepipe/plugin-agent-socket

Let an AI agent use your threepipe app. The agent works the same settings a person sees in the app's panels, plus a
few helpers for the 3D scene:

- **Settings**: every plugin's UI, and the viewer's. It reaches them through uiconfig.js's agent renderer (`outline`,
  `find`, `get`, `set`, `press`). Changes go through the app, so the agent's edits and the person's share one undo
  history.
- **Scene helpers**: `render()` (an image of the view), `scene()`, `select(name)`, `load(url)` and `camera()`.

The tools are served by [Agent Socket](https://agentsocket.dev), through one of two doors:

- **A link, on any page.** Click *Connect AI (copy link)* in the plugin's panel and paste the copied line into any
  agent: Claude, ChatGPT, Codex, or a shell with curl.
- **Inside an AI chat that shows MCP Apps** (claude.ai). The same page opens as an app card in the chat, and the agent
  uses it directly. The scene is kept, so a later card can Continue.

[Example](https://threepipe.org/examples/#agent-socket-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/agent-socket/src/AgentSocketPlugin.ts)

```bash
npm i @threepipe/plugin-agent-socket
```

```ts
import {AgentSocketPlugin} from '@threepipe/plugin-agent-socket'

const ai = viewer.addPluginSync(new AgentSocketPlugin({
    codeMode: true, // the agent may run JavaScript in the page (one tool, `ui_script`, with the helpers as `h`)
}))
ui.setupPluginUi(AgentSocketPlugin) // the "Connect AI (copy link)" button, in a Tweakpane or Blueprint panel

// or from code
const link = await ai.connectLink()
console.log(AgentSocketPlugin.PromptForLink(link.url))
```

## What the agent gets

Without `codeMode`, the agent gets one tool, `ui_call {helper, args}`, which calls one helper at a time. With
`codeMode`, it gets `ui_script {code, why}`, which runs a script with the helpers as `h` and `viewer` in scope. The
helpers:

- **uiconfig.js's**: `outline(path?, depth)`, `find(words)`, `get(path)`, `info(path)`, `set(path, value)`,
  `press(path)`, `history()`, `undo(n)`, `redo(n)`, `changes()` and `help()`.
  - Settings are addressed by paths of label slugs, like `tonemapping/exposure`.
- **This plugin's**:
  - `render(maxSize = 1024, format = 'jpeg')`: an image of the view, once the frame has settled (progressive
    rendering, through `CanvasSnapshotPlugin`).
  - `scene(depth = 3)`: the objects, one per line: name, type, id and materials.
  - `select(nameOrId?)`: selects an object. Its settings, and its material's, then show under `picker/`.
  - `load(url, {clear?, autoScale?, autoCenter?})`: loads a model, a material, an environment map or a scene file.
  - `camera(set?)`: reads the main camera. Given `{position, target, fov, zoom, fit}`, it sets them as one undo step.
    Every value is checked before anything changes.

Each reply starts with what changed since the agent's last call, the person's edits included. Replies are in MCP's
tool-result shape: text as text, images as images.

Your own helpers go on the renderer: `ai.agent.addHelper({name, signature, description}, fn)`. Your own settings go
there too: `ai.agent.appendChild(config)`. With `settings: 'none'`, only what you append is visible.

## An AI that plays along (`/player`)

`AgentSocketPlugin` gives an agent everything: all settings and the scene. In a game that would be cheating. `AgentPlayerPlugin` is for games: the AI
sees what is on the screen, and has a cursor of its own that presses the same buttons and things as the person. It knows and can do no more than they do.

```ts
import {AgentPlayerPlugin} from '@threepipe/plugin-agent-socket/player'

const ai = viewer.addPluginSync(new AgentPlayerPlugin({
    name: 'Nine Lamps',
    is: 'all nine lamps have to be lit. A click on a lamp turns it, and the lamps beside it too.',
    // what one can point at in the scene, as the person knows it
    things: () => lamps.map(o => ({id: o.name, kind: 'lamp', says: o.isLit ? 'Lit' : 'Dark', at: () => o, high: 0.8})),
}))
button.onclick = () => ai.open() // the window with the link
```

- **The person** clicks *Make a link* and pastes the text into their AI chat. *Stop* takes the link back.
  The link goes on working after the page is loaded again, unless the page has no `sessionStorage` (a sandboxed frame): then it needs a new one.
- **The AI** has five tools: `look`, `do` (click, drag, write, move the view, wait, and say something meanwhile), `ask`, `state` and `screenshot`. It finds
  the buttons by itself. What something covers it cannot press.
- **What a game can add**, all optional (`AgentGame`): `state` in numbers, `about` (explains a thing the first time that it is used), `hold` (the game stands
  still meanwhile), `hints`, `screen` and `top` (default: what stands in `role="status"`), `field` (default: the main camera over the ground at y = 0),
  `windows` (a selector, default: dialogs) and `room` (how much of the page bars cover).
- **`data-private`** on an element: the AI neither reads nor presses it.
- **Only what the person can know** belongs into `things` and `state`: no hidden cards, no units in the fog.
- **To change how it plays**, extend `AgentPlayer` (nothing in it is private) and give it in `_makePlayer` of the plugin. A game without a threepipe viewer uses
  `AgentPlayer` and `agentPanel` directly and calls `player.draw(seconds)` in every frame.
- It is an entry of its own, so a game does not load the editor connection with it.

Example: [agent-player](https://threepipe.org/examples/#agent-player/).

## Inside an AI chat (MCP Apps)

Agent Socket's app mode serves the page as an MCP App. You need two things:

1. **A manifest** at `https://<your host>/.well-known/agent-socket-app.json`. It names the app, the script the relay's
   loader runs, and the hosts the page may reach:

   ```json
   {
     "name": "my_3d_app",
     "title": "My 3D app",
     "agentsMd": "# My 3D app\nA threepipe viewer. Its tool is the page's own: ui_script runs JavaScript with the helpers as h (h.help() lists them).",
     "card": {"title": "My 3D app", "subtitle": "A 3D viewer you and your AI share"},
     "script": "https://files.threepipe.org/<path>/examples/agent-socket-plugin/chat-app.js",
     "csp": {
       "connectDomains": ["https://samples.threepipe.org", "https://files.threepipe.org", "https://cdn.jsdelivr.net", "https://unpkg.com", "https://threejs.org"],
       "resourceDomains": ["https://samples.threepipe.org", "https://files.threepipe.org", "https://cdn.jsdelivr.net", "https://unpkg.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://threepipe.org"]
     },
     "open": {"description": "Open the 3D app in the chat.", "inputSchema": {"type": "object", "properties": {"model_url": {"type": "string"}}}}
   }
   ```

2. **The person adds the connector** `https://agentsocket.dev/apps/<your host>/mcp` in Claude.

The page calls `connect({boot})`, and `boot` makes the viewer when the person clicks Open on the card. The example
(the full threepipe editor of the tweakpane-editor example, `startThreeEditor`, with this plugin added) does this in
`script.ts` when `window.AgentSocketLoader` is set. `chat-app.ts` reads `index.html`'s import map and stylesheets,
adds them to the loader page, and runs that script. The editor needs the hosts above: its text geometry fonts come from
threejs.org (the editor does not start without them), its logo from threepipe.org.

The editor shows one mode's settings at a time (Viewer, Post-processing, ...), and hides the folders of the others, so
the agent's `outline()` and `find()` list only the current mode's. The example adds a `mode(name?)` helper that lists the
modes and switches them, as the mode bar does. In the editor, `camera()` moves the editor's own camera (Edit mode); the
saved scene keeps the start view (the scene's default camera), as an export does.

`connect()` keeps the scene through `saveScene()` and `restoreScene()`. The scene is a `.glb` with the viewer's
settings and camera, saved after the agent's calls and the person's edits. Pass your own `keep: {save, restore}`, or
`keep: false` to keep nothing.

Known limits:

- **Continue may not work in a spec-strict frame.** The MCP Apps spec's frame policy has no `blob:` in
  `connect-src`, and threepipe's importer reads a file through a `blob:` URL. In such a frame Continue says why, and
  starts fresh.
- **Hosts must be listed.** `load(url)` and textures only reach the hosts in the manifest's `csp`.
- **Scripts need `eval`.** `codeMode` uses `new Function`. Where the page may not evaluate code, the plugin falls back
  to `ui_call`.
- **An off-screen page draws no frames.** While the chat shows something else, `render()` waits until the app shows.

## Dependencies

- **uiconfig.js's agent entry** (`uiconfig.js/agent`) is bundled into the plugin. Its shared code comes from the
  uiconfig.js inside threepipe: see `uiconfigAgent` in `scripts/vite-utils.mjs`. Until uiconfig.js is published with
  this entry, it comes from a build installed as `uiconfig.js-agent`.
- **Agent Socket's runtime** is loaded from the relay when `connect()` runs: `https://agentsocket.dev/apps/runtime.js`,
  or the `runtimeUrl` option. Inside a chat, the relay's loader has already loaded it.
