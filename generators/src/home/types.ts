import type {Quaternion, Vector3} from 'threepipe'
import type {resolve} from './resolver.js'
import type {Terminal} from '../lib/grammar/index.js'

export type Point = [x: number, y: number, z: number]
/** A home's numbers, worked out: its style and size within its lot (resolver.ts), and what the builders leave each other */
export type Home = ReturnType<typeof resolve> & {/** where leaves and flowers grow on its walls: x, y, z, kind */ planters?: [number, number, number, number][]}
/** Where the house stands in its lot (metres from the lot's front left corner) */
export interface Site {
    left: number
    z: number
    D: number
    /** the middle of the way to the door */
    path: number
    drive?: {x: number, w: number}
    /** taken by garden things: x, z and half sizes */
    zones?: [number, number, number, number][]
    pond?: [number, number]
    terrace?: boolean
}
export type {Terminal}
type Turn = [rx?: number, ry?: number, rz?: number]
/** What the builders draw with: shapes by material name, in the frame they stand in (x along a wall, negative z out of it) */
export interface Kit {
    /** the part the next shapes belong to: '', 'wall', 'roof', 'garden', 'room' */
    part(name: string): void
    /** something that grows here: 0 upright, 1 hanging, 2 a low carpet, 3 climbing */
    mark(x: number, y: number, z: number, type: number): void
    quad(c: string, a: number[], b: number[], d: number[], e: number[], tint?: number): void
    frame(x: number, y: number, z: number, ry: number, fn: () => void, rx?: number, rz?: number): void
    curve(c: string, x: number, y: number, z: number, w: number, h: number, d: number, r: number, wing?: number): void
    rod(c: string, a: number[], b: number[], r: number, name?: string): void
    box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, rx?: number, ry?: number, rz?: number, gain?: number, name?: string): void
    pad(c: string, x: number, y: number, z: number, w: number, h: number, d: number, ...turn: Turn): void
    bud(c: string, x: number, y: number, z: number, w: number, h: number, d: number, rx?: number, ry?: number, rz?: number, gain?: number): void
    ball(c: string, x: number, y: number, z: number, r: number, h?: number, d?: number, gain?: number): void
    cone(c: string, x: number, y: number, z: number, r: number, h: number): void
    hoop(c: string, x: number, y: number, z: number, r: number, rx?: number, ry?: number): void
    urn(c: string, x: number, y: number, z: number, r: number, h: number): void
    rand(): number
    finish(): void
    /** set while plain blocks are drawn */
    preview?: Preview
}
/** Takes the plain blocks of a live preview */
export interface Preview {(m: import('threepipe').Matrix4, color: string): void, quad(c: string, a: number[], b: number[], d: number[], e: number[]): void}
export type Pal = Record<string, any>
export type {Quaternion, Vector3}
