/** Small helpers for the standard parts' parameter schemas and results. Units are metres. */

import type {PartResult, PartSchema, Vec3} from '../types'
import {assemble, Shell} from './geom'

type Prop = PartSchema['properties'][string]

export const num = (description: string, extra: Partial<Prop> = {}): Prop => ({type: 'number', description, ...extra})
export const int = (description: string, extra: Partial<Prop> = {}): Prop => ({type: 'integer', description, ...extra})
export const str = (description: string, values?: string[], extra: Partial<Prop> = {}): Prop => ({type: 'string', description, ...(values ? {enum: values} : {}), ...extra})
export const bool = (description: string, extra: Partial<Prop> = {}): Prop => ({type: 'boolean', description, ...extra})

export const LOD = int('Level of detail, 0 (full) to 2 (far): fewer segments and small details left out. Default 0.', {minimum: 0, maximum: 2, default: 0})

export function schema(properties: Record<string, Prop>, required: string[] = []): PartSchema {
    return {type: 'object', properties: {...properties, lod: LOD}, required, additionalProperties: false}
}

export type Anchors = PartResult['anchors']

export function result(shells: Shell[], anchors: Anchors, smoothAngle: number): PartResult {
    const {mesh, groups} = assemble(shells)
    return {mesh, groups, anchors, smoothAngle}
}

export const anchor = (position: Vec3, normal: Vec3) => ({position, normal})

export function positive(name: string, v: number | undefined): number {
    if (v === undefined || !Number.isFinite(v) || v <= 0) throw new Error(`${name} must be a positive number (metres)`)
    return v
}

/** A named size from a table, or an error listing the table's sizes. */
export function sized<T>(what: string, table: Record<string, T>, name: string): T {
    const v = table[name]
    if (!v) throw new Error(`unknown ${what} size "${name}"; sizes: ${Object.keys(table).join(', ')}`)
    return v
}

export const MM = 0.001
