import {type Ask, type Reply, run} from './run-models.js'

// The small models off the page's thread, so that no picture waits for them.
// (one thing after the other: a model does one at a time)
let line: Promise<void> = Promise.resolve()
onmessage = (e: MessageEvent<Ask>) => {
    const q = e.data
    line = line.then(async() => { try { postMessage({n: q.n, done: await run(q, (model, part) => postMessage({model, part} satisfies Reply))} satisfies Reply) } catch (x) { postMessage({n: q.n, error: String((x as Error)?.message ?? x)} satisfies Reply) } })
}
