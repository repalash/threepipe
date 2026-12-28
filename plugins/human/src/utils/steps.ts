/** Work in small pieces: it stops at each `yield`, so that it can wait there */
export type Steps<T> = Generator<void, T, void>

/** Does all of it now */
export function finish<T>(steps: Steps<T>): T {
    let r = steps.next()
    while (!r.done) r = steps.next()
    return r.value
}

/** How fast work goes on: a few ms each time, in turns with all else that the page does, or all at once after {@link hurry} */
export class Pace {
    private _wake?: () => void
    /** @param now no pauses */
    constructor(public now = false) {}
    /** Someone waits for it */
    hurry() {
        this.now = true
        this._wake?.()
    }
    async rest() {
        if (this.now) return
        await new Promise<void>(done => {
            this._wake = done
            // not when the page is idle: one that refines a still picture hardly ever is
            setTimeout(done)
        })
    }
    async run<T>(steps: Steps<T>, ms = 8): Promise<T> {
        for (;;) {
            if (this.now) return finish(steps)
            await this.rest()
            for (const end = performance.now() + ms; !this.now && performance.now() < end;) {
                const r = steps.next()
                if (r.done) return r.value
            }
        }
    }
}
