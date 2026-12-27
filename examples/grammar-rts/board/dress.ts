import type {IMaterial} from 'threepipe'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'

// What each of the game's materials is in the look (looklab/style.ts): its kind and the clean colour it simplifies to.
// The first pattern that fits a material's name says; one no pattern names keeps its own colour, in the look's light.

const painted = (clean: string): Surface => ({kind: KIND.painted, clean})
const RULES: [RegExp, Surface][] = [
    [/^Terrain$/, {kind: KIND.ground, ref: 0.15}], [/^Water$/, {kind: KIND.water}], [/glass/i, {kind: KIND.glass}],
    [/^MeadowFlowers/, {kind: KIND.flower}], [/^MeadowPebbles/, painted('#c9c2cc')], [/^(Horse|Crowd|Caparison|Deer|Hoof|Antler|Load)/, {kind: KIND.figure}],
    [/^(Tool handle|Engine timber|Stump)/, painted('#96705a')], [/^Engine hide/, painted('#d8bf94')], [/iron$/i, {kind: KIND.plain}],
    [/^PlasterOchre/, {kind: KIND.painted, clean: '#f0cf8e'}], [/^PlasterRose/, {kind: KIND.painted, clean: '#f0b9a4'}], [/^PlasterBlue/, {kind: KIND.painted, clean: '#b9cfe6'}],
    [/^(Plaster|lime|Canvas|Dial)/, {kind: KIND.plaster, clean: '#f3e6cc'}],
    [/^thatch/, {kind: KIND.thatch, clean: '#d3ad72'}], [/^Reed/, {kind: KIND.thatch, clean: '#d3ad72', span: 1.72, up: [1, 0]}], [/^ThatchOld/, {kind: KIND.thatch, clean: '#c9a56e', span: 0.54, up: [0, 1]}],
    [/^Thatch/, {kind: KIND.thatch, clean: '#d3ad72', span: 2.5, up: [0, 1]}], [/^(Hay|Ridge|Wicker)/, painted('#d3ad72')], [/^(CropGold|CropRipening|Ears|Grain)/, painted('#efc65c')], [/^(CropGreen|Crop$|Greens)/, {kind: KIND.green, ref: 0.16}],
    [/^(SlateRoof|SlateCap|Slate|slate)/, painted('#7d84a0')], [/^(Tile|tile|clay|brick|Brick)/, painted('#d9775a')], [/^Shingle/, painted('#a89a8c')],
    [/^(Paving|Cobbles|Paver|Yard pavers)/, {kind: KIND.paving, clean: '#c4bcc4'}], [/^(Tilled|Mud)/, painted('#a9805f')], [/^(Earth|Sawdust|Pit)/, painted('#c6a070')],
    [/^(Meadow|Tuft)/, {kind: KIND.tuft, ref: 0.24}], [/^(Turf|Yard$|Grass|Lawn)/, {kind: KIND.green, ref: 0.15}], [/^(Leaves|leaf|Garden leaves|Bush)/i, {kind: KIND.leaf, ref: 0.18}], [/^Flowers/, {kind: KIND.flower}],
    [/^(Ore|ore)/, painted('#b0605a')], [/(Stone|stone|Ashlar|Scorched)/, painted('#b9b0bd')],
    [/^(Timber|Oak|oak|Frame|Logs|LogWood|Bark|bark|Garden oak)/, painted('#96705a')], [/^(Planks|Fence|Stake|Sawn|Crate|BarrelWood|Yard fence)/, painted('#bd8a68')],
    [/^(Door|Shutter|paint)/, {kind: KIND.painted, accent: '#f27f66'}], [/^Banner/, {kind: KIND.painted, accent: '#3f6fd8'}], [/^(Rope|Sack)/, painted('#d8bf94')],
    [/^(Gourds|Apples)/, {kind: KIND.painted, accent: '#ff9b3d'}], [/^(Copper|Bronze|Gold)/, painted('#e0a95e')], [/^Water/, painted('#5fb3c8')], [/^(Figures|Crowd)/, {kind: KIND.figure}],
]

/** A material's colour in the look, by its name (undefined: its own) */
export const lookColour = (name: string): string | undefined => { const s = RULES.find(([r]) => r.test(name))?.[1]; return s?.clean ?? s?.accent }

/** The look on a material, by its name */
export function dress(m: unknown) {
    const x = m as IMaterial, team = x.userData.teamColour as string | undefined
    // (cloth in its owner's colour)
    dressMaterial(x, team ? {kind: KIND.painted, accent: team} : RULES.find(([r]) => r.test(x.name))?.[1] ?? {kind: KIND.plain})
}
