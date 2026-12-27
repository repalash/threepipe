import type {GenPieceSpec} from '../lib/grammar/index.js'

/** How the timber cottage's pieces are shaped */
export default {
    "Timber": {
        "gen": "bevel",
        "radius": 0.02,
        "segments": 2
    },
    "Trim": {
        "gen": "bevel",
        "radius": 0.012,
        "segments": 2
    },
    "Infill": {
        "gen": "bevel",
        "radius": 0.012,
        "segments": 2
    },
    "Step": {
        "gen": "bevel",
        "radius": 0.035,
        "segments": 2
    },
    "Cap": {
        "gen": "bevel",
        "radius": 0.02,
        "segments": 1
    },
    "Ridge": {
        "gen": "bevel",
        "radius": 0.325,
        "segments": 5
    },
    "BraceLeft": {
        "gen": "frame",
        "posts": 0,
        "sill": 0,
        "plate": 0,
        "rails": 0,
        "braces": "all",
        "lean": "left",
        "brace": 0.15,
        "spacing": 50,
        "bevel": 0.015
    },
    "BraceRight": {
        "gen": "frame",
        "posts": 0,
        "sill": 0,
        "plate": 0,
        "rails": 0,
        "braces": "all",
        "lean": "right",
        "brace": 0.15,
        "spacing": 50,
        "bevel": 0.015
    },
    "WinFrame": {
        "gen": "frame",
        "post": 0.058,
        "beam": 0.06,
        "spacing": 0.4,
        "rails": 1,
        "braces": "none",
        "bevel": 0.008,
        "jitter": 0.002
    },
    "Shutter": {
        "gen": "planks",
        "axis": "y",
        "width": 0.12,
        "gap": 0.004,
        "bevel": 0.004,
        "jitterTilt": 0.002,
        "backing": 0.4
    },
    "Door": {
        "gen": "planks",
        "axis": "y",
        "width": 0.15,
        "gap": 0.006,
        "bevel": 0.006,
        "jitterLength": 0.004,
        "backing": 0.4
    },
    "Plinth": {
        "gen": "stones",
        "depth": 0.28,
        "course": 0.19,
        "lengthMin": 0.35,
        "lengthMax": 0.65,
        "bevel": 0.04,
        "jitter": 0.029,
        "mortar": 0.03
    },
    "ChimneyStones": {
        "gen": "stones",
        "course": 0.22,
        "lengthMin": 0.25,
        "lengthMax": 0.5,
        "bevel": 0.03,
        "jitter": 0.015
    },
    "WellStones": {
        "gen": "stones",
        "course": 0.19,
        "lengthMin": 0.2,
        "lengthMax": 0.42,
        "bevel": 0.03,
        "jitter": 0.015
    },
    "Thatch": {
        "gen": "thatch",
        "depth": 0.39,
        "thickness": 0.12,
        "layer": 0.32,
        "length": 0.95,
        "ragged": 0.085,
        "wave": 1.5,
        "bevel": 0.053,
        "lift": 0.095,
        "eave": 1.8
    },
    "Fence": {
        "gen": "frame",
        "depth": 0.12,
        "post": 0.14,
        "beam": 0.095,
        "spacing": 1.8,
        "rails": 2,
        "braces": "none",
        "sill": 0,
        "plate": 0,
        "bevel": 0.012,
        "jitter": 0.018
    },
    "Logs": {
        "gen": "logs",
        "radius": 0.08,
        "axis": "z"
    },
    "Barrel": {
        "gen": "post",
        "segments": 18,
        "bulge": 0.12
    },
    "Tuft": {
        "gen": "tuft",
        "blades": 14,
        "lean": 0.55
    },
    "Soil": {
        "gen": "bevel",
        "radius": 0.03,
        "segments": 2
    },
    "Haystack": {
        "gen": "post",
        "segments": 20,
        "taper": 0.75,
        "bulge": 0.3
    }
} as unknown as Record<string, GenPieceSpec>
