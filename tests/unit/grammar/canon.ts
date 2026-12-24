/** JSON with sorted keys and -0 kept apart from 0: an exact comparison of plain data (`toEqual` does not sort keys
 * in its messages, and this keeps the sign of zero visible). */
export function canon(v: unknown): string {
    return JSON.stringify(v, (_k, x) => {
        if (Object.is(x, -0)) return '-0'
        if (x && typeof x === 'object' && !Array.isArray(x)) {
            return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
        }
        return x
    })
}
