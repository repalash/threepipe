import type {Biome} from './types.js'
import {forest} from '../forest/stage.js'
import {bridgeStage} from '../forest/bridge.js'

/** The stages by id, in the menu's order: a new stage is one file and one entry here. */
export const BIOMES: Record<string, Biome> = Object.fromEntries([forest, bridgeStage].map(b => [b.id, b]))
