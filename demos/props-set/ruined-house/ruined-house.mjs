/**
 * ruined-house: the stone cottage (dwellings/cottage.mjs) built whole and then broken (dwellings-set.spec.md 1.8):
 * roofless by default; variants `collapsed-roof` (the couples fallen in) and `burnt` (fallen and charred, shortened).
 */
import {buildCottage} from '../dwellings/cottage.mjs'

export const meta = {id: 'ruined-house', label: 'Ruined house (roofless rubble cottage)', originPart: 'floor', colors: {'wood-raw': '#6f5d48'},
    variants: {'collapsed-roof': {params: {ruin: 'collapsed-roof'}}, burnt: {params: {ruin: 'burnt'}},
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})}}

export function build(b) { return buildCottage(b, {ruin: b.params.ruin ?? 'roofless'}) }
