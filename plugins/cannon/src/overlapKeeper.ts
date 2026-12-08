/**
 * cannon-es's OverlapKeeper (the shape and body pairs of a step, for its begin/end contact events), with keys that
 * don't overflow. cannon-es packs a pair of ids into one 32-bit key (`i << 16 | j`), and shape and body ids come from
 * global counters that never go back: once the smaller id of a pair passed 32,767 (a page that made 32,768 shapes: a
 * 9,800-triangle static mesh is 9,800 a play) the key went negative, the events carried null shapes, and the plugin got
 * no touch, hit or sensor event again. Here a key is `i * 2^26 + j`, exact in a double for ids below 2^26 (67 million).
 * The same interface and algorithm (insertion-sorted keys, a linear diff of this step's against the last), set on the
 * plugin's world as `shapeOverlapKeeper` and `bodyOverlapKeeper`.
 * See issues/open/cannon-shape-id-overflow-events.md.
 */
export class WideOverlapKeeper {
    current: number[] = []
    previous: number[] = []

    static readonly SPAN = 2 ** 26

    getKey(i: number, j: number) {
        return i < j ? i * WideOverlapKeeper.SPAN + j : j * WideOverlapKeeper.SPAN + i
    }

    set(i: number, j: number) {
        // insertion sort: the diff stays linear
        const key = this.getKey(i, j), current = this.current
        let index = 0
        while (key > current[index]) index++
        if (key === current[index]) return
        for (let k = current.length - 1; k >= index; k--) current[k + 1] = current[k]
        current[index] = key
    }

    tick() {
        const tmp = this.current
        this.current = this.previous
        this.previous = tmp
        this.current.length = 0
    }

    getDiff(additions: number[], removals: number[]) {
        const a = this.current, b = this.previous
        let j = 0
        for (const key of a) {
            while (key > b[j]) j++
            if (key !== b[j]) unpackAndPush(additions, key)
        }
        j = 0
        for (const key of b) {
            while (key > a[j]) j++
            if (a[j] !== key) unpackAndPush(removals, key)
        }
    }
}

function unpackAndPush(array: number[], key: number) {
    const i = Math.floor(key / WideOverlapKeeper.SPAN)
    array.push(i, key - i * WideOverlapKeeper.SPAN)
}
