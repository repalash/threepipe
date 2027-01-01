import type {StageRules} from './surface.js'

/**
 * Each stage's own rules (gravity, grip, bounce, drag, surface patches): a plain module so the headless test drives
 * every one of them (test/physics.test.ts). Countryside keeps the classic values (Meadow Run is tuned on them).
 */
export const RULES: Record<string, StageRules> = {
    countryside: {label: 'Classic grip'},
    desert: {label: 'Loose sand: less grip', friction: 0.68},
    farm: {label: 'Mud in the furrows: slippery patches', patches: {kind: 'mud', every: [90, 200], length: [10, 22], friction: 0.42, tint: [0.55, 0.42, 0.3]}},
    alpine: {label: 'Ice on the road: little grip on the blue patches', friction: 0.8, patches: {kind: 'ice', every: [110, 240], length: [12, 30], friction: 0.12, tint: [1.15, 1.55, 2.4]}},
    autumn: {label: 'Wet leaves: a softer grip', friction: 0.62},
    savanna: {label: 'Hardpan: firm grip and bouncy landings', friction: 1.0, restitution: 0.18},
    volcano: {label: 'Hot updrafts: low gravity, long jumps', gravity: 7.4},
    bayou: {label: 'Swamp mud: drag and a soft grip', friction: 0.6, drag: 0.22},
    mine: {label: 'Gravel: grippy and rough', friction: 1.05},
    oilfield: {label: 'Oil slicks: black patches with almost no grip', patches: {kind: 'oil', every: [100, 220], length: [8, 18], friction: 0.08, tint: [0.05, 0.05, 0.05]}},
}
