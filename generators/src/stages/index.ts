/** The post stages a grammar registry may name in `post` (stage.ts) */
import {details} from './details.js'
import type {GrammarStage} from './stage.js'

export * from './stage.js'
export {details}

export const GRAMMAR_STAGES: Record<string, GrammarStage> = {details}
