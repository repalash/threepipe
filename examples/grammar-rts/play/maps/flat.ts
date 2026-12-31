import type {Made} from '../made.js'

// Level ground with nothing on it, to try things on (examples/grammar-sandbox).

export const flat = (): Made => ({starts: [[0, 0]], given: [], height: () => 0, steep: () => false})
