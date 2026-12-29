import {type Ask, type Carve, rockFace, type Stone} from './rockmake.js'

// The worker that carves rock (rockface.ts asks it): first it is given the stones and what to carve by, then piece after piece.

let stones: Stone[] = [], carve: Carve
const page = self as unknown as {onmessage: (e: {data: {stones: Stone[], carve: Carve} | {key: number, ask: Ask}}) => void, postMessage(v: unknown, give?: Transferable[]): void}
page.onmessage = ({data}) => {
    if ('stones' in data) { ({stones, carve} = data); return }
    const face = rockFace(data.ask, stones, carve)
    page.postMessage({key: data.key, face}, face ? [face.p.buffer, face.n.buffer, face.c.buffer] as Transferable[] : [])
}
