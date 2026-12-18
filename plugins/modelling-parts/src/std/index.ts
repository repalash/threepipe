/**
 * Standard parts: the building blocks of everyday objects at real sizes - panels, sections, frames, posts, rails,
 * boards, fasteners, hinges, handles, knobs, glass, legs and feet. Metres, sizes by name from `./standards`; one
 * material each; every part takes `lod` (0 to 2).
 */
import type {PartDefinition} from '../types'
import {panel, section} from './profile'
import {frame, post, rail} from './structure'
import {board} from './timber'
import {bolt, nut, rivet, screwHead, washer} from './fastener'
import {handle, hinge, knob} from './hardware'
import {foot, leg, pane} from './furniture'

export * from './geom'
export * from './profile'
export * from './structure'
export * from './timber'
export * from './fastener'
export * from './hardware'
export * from './furniture'
export * as standards from './standards'

export const STANDARD_PARTS: PartDefinition<any>[] = [
    panel, section, frame, post, rail, board,
    bolt, nut, washer, screwHead, rivet,
    hinge, handle, knob, pane, leg, foot,
]
