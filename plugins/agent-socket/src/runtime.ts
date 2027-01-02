// The part of agent-socket's runtime (`@agent-socket/sdk/mcp-app`, served by the relay as `<relay>/apps/runtime.js`,
// `window.AgentSocket`) that this plugin uses. The relay serves the runtime of its own version, so a page inside an AI
// chat (where the relay's loader has already loaded it) and a page that loads it here run the same code.
// See https://github.com/blitzdotdev/agent-socket/blob/master/sdk/README.md

/** A tool as agent-socket registers it: a path the agent calls with a JSON body */
export interface AgentSocketTool {
    method?: string
    path: string
    description: string
    // agent-socket's field name
    // eslint-disable-next-line @typescript-eslint/naming-convention
    input_schema?: unknown
    handler: (call: {body?: string}) => unknown
}

/** A link an agent uses to reach the app (link door) */
export interface AgentSocketLink {
    url: string
    token: string
    label?: string
}

/** The link door's session (`@agent-socket/sdk`'s Session, the part used here) */
export interface AgentSocketSession {
    readonly sessionId: string
    /** With the id: goes on with the same session after the page was loaded again, see {@link AgentSocketConnectOptions.resume} */
    readonly resumeSecret?: string
    readonly connected: boolean
    mintAgentToken(opts: {label: string}): Promise<AgentSocketLink>
    revokeAgentToken(token: string): Promise<{ok: boolean}>
    updateTools(tools: AgentSocketTool[], agentsMd?: string): Promise<void>
    completeTask(taskId: string, result?: {status?: number, body?: unknown}): void
    close(): void
}

/** What `connect()` returns, in either door */
export interface AgentSocketApp {
    /** `link`: a page anywhere, reached through links; `mcp-app`: inside an AI chat (claude.ai), as an MCP App */
    door: 'link' | 'mcp-app'
    /** The link door's session */
    session?: AgentSocketSession
    completeTask(taskId: string, result?: {status?: number, body?: unknown}): void
    /** Tells the agent what the person did (inside a chat; nothing in the link door) */
    tell(kind: 'action' | 'message', text: string, data?: unknown): Promise<void>
    /** Replaces what the agent reads about the app on its next turn (inside a chat) */
    updateModelContext(text: string): Promise<void>
    /** Keeps the app's work for Continue on a later card (inside a chat, with a runtime that has it) */
    save?(): Promise<boolean>
}

/** `connect()`'s options, as the runtime takes them */
export interface AgentSocketConnectOptions {
    appId: string
    agentsMd: string
    appDescription?: string
    tools: AgentSocketTool[]
    baseUrl?: string
    boot: (el: HTMLElement, options: Record<string, unknown>) => void | Promise<void>
    teardown?: () => void | Promise<void>
    save?: () => unknown | Promise<unknown>
    restore?: (state: unknown) => void | Promise<void>
    card?: {title?: string, subtitle?: string | ((options: Record<string, unknown>) => string), icon?: string}
    el?: HTMLElement
    /** The link door: the session of before, so that its links go on working */
    resume?: {sessionId: string, secret: string}
    /** The link door: the session has another id now, and its links other addresses (old to new) */
    onSessionChanged?: (change: {tokensRemapped?: Record<string, string>}) => void
}

export interface AgentSocketRuntime {
    connect(options: AgentSocketConnectOptions): Promise<AgentSocketApp>
}

const loading = new Map<string, Promise<AgentSocketRuntime>>()

/**
 * The runtime: `window.AgentSocket` when the page has it (the relay's loader page inside an AI chat loads it before the
 * app's script), else loaded from `url` with a script tag.
 */
export function loadAgentSocketRuntime(url: string): Promise<AgentSocketRuntime> {
    const existing = (globalThis as {AgentSocket?: AgentSocketRuntime}).AgentSocket
    if (existing?.connect) return Promise.resolve(existing)
    if (typeof document === 'undefined') return Promise.reject(new Error('agent-socket\'s runtime needs a page (document)'))
    let p = loading.get(url)
    if (!p) {
        p = new Promise<AgentSocketRuntime>((resolve, reject) => {
            const script = document.createElement('script')
            script.src = url
            script.crossOrigin = 'anonymous'
            script.onload = () => {
                const rt = (globalThis as {AgentSocket?: AgentSocketRuntime}).AgentSocket
                if (rt?.connect) resolve(rt)
                else reject(new Error(`${url} loaded, but it set no AgentSocket.connect`))
            }
            script.onerror = () => reject(new Error(`could not load agent-socket's runtime from ${url}`))
            document.head.appendChild(script)
        })
        p.catch(() => loading.delete(url))
        loading.set(url, p)
    }
    return p
}
