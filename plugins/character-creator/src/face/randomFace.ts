import {MathUtils} from 'threepipe'
import {gaussian, type IRIS_COLORS, seededRandom} from '@threepipe/plugin-human'
import type {FaceRecipe, HAIR_COLORS} from './Face'
import type {FaceIdentity} from './FaceModel'
import {FACE_LINES} from '../sculpt/wrinkles'

type Hair = keyof typeof HAIR_COLORS
type Iris = keyof typeof IRIS_COLORS
/** What tends to go together in the four groups of {@link FaceIdentity.ancestry}: skin from and to, colours of hair and eyes, curls */
const GROUPS: {melanin: [number, number], hair: [Hair, number][], eyes: [Iris, number][], curls: [number, number]}[] = [
    {melanin: [0.05, 0.6], hair: [['black', 5], ['darkBrown', 5], ['brown', 1]], eyes: [['dark', 4], ['brown', 5], ['hazel', 1], ['green', 0.5]], curls: [0, 0.4]},
    {melanin: [-0.05, 0.4], hair: [['black', 8], ['darkBrown', 2]], eyes: [['dark', 7], ['brown', 3]], curls: [0, 0.1]},
    {melanin: [-0.3, 0.15], hair: [['darkBrown', 3], ['brown', 4], ['lightBrown', 3], ['blond', 2], ['auburn', 0.7], ['ginger', 0.5], ['black', 0.7]], eyes: [['blue', 4], ['grey', 1.5], ['green', 1.5], ['hazel', 2], ['brown', 3]], curls: [0, 0.35]},
    {melanin: [0.6, 1.7], hair: [['black', 9], ['darkBrown', 1]], eyes: [['dark', 7], ['brown', 3]], curls: [0.6, 1]},
]

/**
 * The recipe of a person who does not exist. The same seed gives the same person. What is given in `known` stays, and the
 * rest is chosen to go with it: skin, hair and eyes with the ancestry, white hair and spots with the age.
 */
export function randomFace(seed = Math.floor(Math.random() * 1e6), known: Pick<FaceRecipe, 'age' | keyof FaceIdentity> = {}): FaceRecipe {
    const random = seededRandom(seed * 12289 + 41), between = (a: number, b: number) => a + (b - a) * random(), round = (v: number) => Math.round(v * 100) / 100 || 0 // not -0, which JSON does not keep
    const pick = <T>(list: [T, number][]) => {
        let at = random() * list.reduce((s, l) => s + l[1], 0)
        return (list.find(l => (at -= l[1]) <= 0) ?? list[0])[0]
    }
    const main = Math.floor(random() * 4), mixed = random() < 0.25 ? Math.floor(random() * 4) : main
    const ancestry = known.ancestry ?? [0, 1, 2, 3].map(i => round((i === main ? 0.7 : 0) + (i === mixed ? 0.3 : 0))) as [number, number, number, number]
    const woman = random() < 0.5, feminine = known.feminine ?? round(woman ? between(0.8, 1) : between(0, 0.2)), female = feminine > 0.5
    const age = known.age ?? Math.round(24 + 56 * random() ** 1.6), old = MathUtils.smoothstep(age, 34, 78)
    const sum = ancestry.reduce((a, b) => a + b, 0) || 1, group = GROUPS[pick(ancestry.map((a, i) => [i, a] as [number, number]))]
    const melanin = round(ancestry.reduce((s, a, i) => s + a / sum * MathUtils.lerp(GROUPS[i].melanin[0], GROUPS[i].melanin[1], (random() + random()) / 2), 0))
    const fair = MathUtils.smoothstep(0.25 - melanin, 0, 0.45), long = female && random() < 0.72 * (1 - 0.8 * old) // older women mostly have it shorter
    const curls = round(between(group.curls[0], group.curls[1])), length = Math.round(long ? between(170, 300) : female ? between(18, 45) : between(3, 32) * (random() < 0.2 ? 1.6 : 1))
    const beard = !female && random() < 0.42
    const recipe: FaceRecipe = {
        variety: 1, neck: round(MathUtils.clamp((female ? 0.2 : 0.85) + 0.15 * gaussian(random), 0, 1.3)), ...known, seed, feminine, ancestry, age,
        // every face leans a little to one side of the average here and there
        shape: known.shape ?? {}, skin: {
            melanin, blood: round(between(0.05, 0.4) * (0.5 + 0.7 * fair)), unevenness: round(between(0.3, 0.9) + 0.4 * old), freckles: random() < 0.35 * fair + 0.06 ? round(between(0.25, 1)) : 0,
            moles: Math.round(between(0, 9)), spots: round(old * between(0.2, 1)), blemishes: age < 40 && random() < 0.35 ? round(between(0.15, 0.7)) : 0, clear: round(between(0.35, 0.85) * (1 - 0.5 * old)),
            lips: round(female ? between(0.25, 0.7) : between(0.1, 0.35)), shaved: female || beard ? 0 : round(between(0, 0.6)), seed, shine: round(between(0.75, 1.15)), pores: round(between(0.7, 1.4) + (female ? -0.2 : 0.1)), scatter: 1,
        },
        eyes: {color: pick(group.eyes), pupil: round(1.7 + 0.2 * gaussian(random)), open: round((female ? 1.55 : 1) + 0.25 * gaussian(random))},
        hair: {
            amount: round(female ? 1 : 1 - 0.75 * old * random()), length, sides: long || curls > 0.55 ? length : Math.round(length * between(female ? 0.6 : 0.25, 1)), curls, color: pick(group.hair), grey: round(MathUtils.clamp(old * between(0.3, 1.4), 0, 1)),
            comb: long ? pick([['parted', 3], ['left', 2], ['right', 2], ['back', 1]]) : curls > 0.55 ? 'none' : pick([['left', 2], ['right', 2], ['forward', 2], ['back', 2], ['none', 1]]), volume: round(between(0.25, 0.8)),
        },
        brows: {amount: round(between(0.7, 1.2)), width: round(female ? between(0.6, 0.85) : between(0.85, 1.25)), length: round(female ? between(6, 7.5) : between(7.5, 9) + 2 * old)},
        beard: {amount: beard ? round(between(0.25, 0.9)) : 0, length: Math.round(random() < 0.3 ? between(6, 18) : between(1, 5)), style: random() < 0.75 ? 'full' : 'goatee'},
    }
    // last, so that a seed goes on giving the same person
    recipe.skin!.oil = round(between(0.2, 1) * (1 - 0.4 * old))
    Object.assign(recipe.skin!, {wrinkles: round(between(0.75, 1.25)), poreSize: round((female ? 0.85 : 1.05) + between(-0.2, 0.35))})
    Object.assign(recipe.eyes!, {veins: round(between(0.4, 1.3) + 0.5 * old), yellow: round(between(0.05, 0.2) + 0.35 * old), lashes: {amount: round(female ? between(1.2, 2) : between(0.8, 1.3)), length: round(female ? between(1, 1.25) : between(0.8, 1)), curl: round(female ? between(0.2, 0.7) : between(0, 0.3))}})
    // everyone has some lines more than others, and more or less of all of them
    const lined = between(0.75, 1.15), line = () => round(MathUtils.clamp(lined + 0.3 * gaussian(random), 0.15, 1.5))
    recipe.lines = Object.fromEntries(FACE_LINES.map(k => [k, line()]))
    // the hair of men goes back with age, for some a lot
    const bald = female ? 0.15 * old * random() : random() ** 1.4 * MathUtils.smoothstep(age, 24, 62)
    Object.assign(recipe.hair!, {line: round(0.5 * bald * random()), temples: round(bald * between(0.4, 1)), crown: round(female || random() < 0.5 ? 0 : bald * random())})
    Object.assign(recipe.beard!, {curls: round(MathUtils.clamp(0.7 * curls + between(0, 0.2), 0, 1)), moustache: round(between(0.6, 1.1)), sides: round(between(0.35, 1))})
    return recipe
}
