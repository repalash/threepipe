/**
 * Yields to the event loop (a new task) without a timer: a background tab throttles chained setTimeout calls to
 * once a second, and after a few minutes hidden to once a minute, which stalls a film driven over a socket.
 */
export function nextTask() {
    return new Promise<void>(res => {
        const ch = new MessageChannel()
        ch.port1.onmessage = () => { ch.port1.close(); res() }
        ch.port2.postMessage(0)
    })
}
