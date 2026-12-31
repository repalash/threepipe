// What happened inside, step by step, from what was said to what is done: written down by the code itself as it runs (words.ts, places.ts, sense.ts, village.ts),
// and shown in the sandbox (talk/inside.ts). Nothing depends on it.

export interface Row {name: string, /** how well it fits, 0 to 1 */ fit: number, more?: string}
export interface Step {title: string, says: string, rows?: Row[], /** which row was taken */ taken?: number, /** where in the code */ code: string, /** which list of data.json was read */ data?: string}
export class Trace {
    readonly steps: Step[] = []
    readonly at = performance.now()
    constructor(readonly said: string) {}
    add(s: Step) { this.steps.push(s); return this }
}
export const percent = (v: number) => Math.round(v * 100) + '%'
