/**
 * units: one builder per unit, on the body (body.mjs) with its gear (gear.mjs). Each returns the body's joints.
 * Gear names: `<unit>-weapon` (in hand-r), `-shield` / `-bow` (in hand-l), `-helmet` / `-hood` (on head),
 * `-quiver` / `-pavise` (on torso), `-pauldron-l/-r` (on arm-upper). A held item's origin is the fist's grip point and
 * its node carries its turn; worn gear has the pivot of the part it rides on.
 * Materials per unit are kept to six (ART.md); the list is in README.md.
 */
import {must} from '../lib.mjs'
import {body, place, armSteps, deg, rbox, tmp} from './body.mjs'
import {sword, pick, spear, bow, crossbow, roundShield, kiteShield, lance, hood, kettleHat, skullcap, sallet, greatHelm, quiver, pavise, pauldron} from './gear.mjs'

/** villager: tunic, team hood and cowl, a pick in the right hand. skin cloth team leather timber iron */
export async function villager(s, U = 'villager') {
    const J = await body(s, U, {shirt: 'cloth', upper: 'cloth', sleeves: 'skin', skirt: 'cloth', skirtLen: 0.3, trousers: 'leather', boots: 'leather', belt: 'leather', hair: null, eyes: 'timber', arms: {bendR: -30}})
    await hood(s, `${U}-hood`, {mat: 'team', pivot: J.joint.head})
    await pick(s, `${U}-weapon`)
    await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(75)], ...armSteps(J.rot.r)]})
    return J
}

/** militia: padded coat, iron skullcap, team sash, sword and round shield. skin cloth team leather steel iron */
export async function militia(s, U = 'militia') {
    const J = await body(s, U, {shirt: 'cloth', upper: 'cloth', sleeves: 'cloth', skirt: 'cloth', skirtLen: 0.36, trousers: 'leather', boots: 'leather', belt: 'team', hair: null, eyes: 'leather', collar: 'cloth', bulk: 1.05, arms: {bendR: -30, bendL: -35}})
    await skullcap(s, `${U}-helmet`, {mat: 'iron', pivot: J.joint.head})
    await sword(s, `${U}-weapon`)
    await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(60)], ...armSteps(J.rot.r)]})
    await roundShield(s, `${U}-shield`)
    await place(s, `${U}-shield`, {at: J.grip.l, steps: [['y', deg(40)], ['z', deg(8)]]})
    return J
}

/** spearman: team tabard over a padded coat, kettle hat, long spear, kite shield. skin cloth team leather timber steel */
export async function spearman(s, U = 'spearman') {
    const J = await body(s, U, {shirt: 'team', upper: 'cloth', sleeves: 'cloth', skirt: 'team', skirtLen: 0.32, trousers: 'cloth', boots: 'leather', belt: 'leather', hair: null, eyes: 'leather', arms: {bendR: -40, bendL: -35}})
    await kettleHat(s, `${U}-helmet`, {mat: 'steel', pivot: J.joint.head})
    await spear(s, `${U}-weapon`)
    await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(6)]]})
    await kiteShield(s, `${U}-shield`)
    await place(s, `${U}-shield`, {at: J.grip.l, steps: [['y', deg(40)], ['z', deg(6)]]})
    return J
}

/** archer: leather jerkin, team hood, quiver on the back, longbow in the left hand. skin cloth team leather timber timber-light */
export async function archer(s, U = 'archer') {
    const J = await body(s, U, {shirt: 'leather', upper: 'cloth', sleeves: 'cloth', skirt: 'leather', skirtLen: 0.28, trousers: 'timber-light', boots: 'leather', belt: 'timber', hair: null, eyes: 'timber', arms: {bendL: -50, spreadL: 12, bendR: -22}})
    await hood(s, `${U}-hood`, {mat: 'team', pivot: J.joint.head})
    await quiver(s, `${U}-quiver`, {pivot: J.joint.torso})
    await bow(s, `${U}-bow`)
    await place(s, `${U}-bow`, {at: J.grip.l, steps: [['z', deg(-6)]]})
    return J
}

/** crossbowman: team tabard, padded sleeves, iron sallet, crossbow, pavise on the back. skin cloth team leather timber iron */
export async function crossbowman(s, U = 'crossbowman') {
    const J = await body(s, U, {shirt: 'team', upper: 'cloth', sleeves: 'cloth', skirt: 'cloth', skirtLen: 0.3, trousers: 'leather', boots: 'leather', belt: 'leather', hair: null, eyes: 'leather', arms: {bendR: -62, spreadR: 10, bendL: -20}})
    await sallet(s, `${U}-helmet`, {mat: 'iron', pivot: J.joint.head})
    await pavise(s, `${U}-pavise`, {pivot: J.joint.torso})
    await crossbow(s, `${U}-weapon`)
    await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(-8)], ['y', deg(8)]]})
    return J
}

/**
 * knight: full plate under a team surcoat with a gold cross, great helm with a team plume, pauldrons, sword
 * (or a lance: `weapon: 'lance'`). steel team iron leather gold
 */
export async function knight(s, U = 'knight', {weapon = 'sword', skirtLen = 0.42, arms = {bendR: -30, bendL: -24}} = {}) {
    const cross = async() => [
        await rbox(s, tmp(), {size: [0.07, 0.26, 0.05], at: [0, 0.27, 0.155], bevel: 0.012, mat: 'gold'}),
        await rbox(s, tmp(), {size: [0.22, 0.07, 0.05], at: [0, 0.31, 0.155], bevel: 0.012, mat: 'gold'}),
    ]
    const J = await body(s, U, {head: false, gorget: 'steel', shirt: 'team', upper: 'steel', sleeves: 'steel', hands: 'steel', skirt: 'team', skirtLen, trousers: 'steel', shins: 'steel', boots: 'steel', belt: 'leather', hair: null, eyes: 'leather', bulk: 1.06, arms, extra: {torso: cross}})
    await greatHelm(s, `${U}-helmet`, {pivot: J.joint.head})
    for (const [side, sd] of [['l', 1], ['r', -1]]) await pauldron(s, `${U}-pauldron-${side}`, {side: sd, pivot: J.joint['arm-upper-' + side]})
    if (weapon === 'sword') {
        await sword(s, `${U}-weapon`)
        await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(60)], ...armSteps(J.rot.r)]})
    } else {
        await lance(s, `${U}-weapon`)
        await place(s, `${U}-weapon`, {at: J.grip.r, steps: [['x', deg(12)]]})
    }
    return J
}

/** Every object of a unit (its name prefix). */
export const partsOf = async(s, U) => (await must(s, {op: 'inspect'})).data.names.filter(n => n.startsWith(U + '-'))
