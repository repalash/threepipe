// JSON text of the plain data of the AST and the model, as serde_json reads and writes it.
// `JSON.stringify` writes -0 as `0`; serde_json writes `-0.0`, and a literal `-0` in a grammar is `Lit(-0.0)`.
// `stringifyJson` keeps the sign, so the text parses back (with `JSON.parse`, or in Rust) to the same values.
/**
 * The value as JSON text, like `JSON.stringify(value)` (no indentation, `undefined` fields left out), except that -0
 * is written `-0.0` as serde_json does, and NaN and infinities `null` as both do.
 */
export function stringifyJson(value) {
    if (value === null || value === undefined)
        return 'null';
    switch (typeof value) {
        case 'number':
            if (!Number.isFinite(value))
                return 'null';
            return Object.is(value, -0) ? '-0.0' : JSON.stringify(value);
        case 'string':
        case 'boolean':
            return JSON.stringify(value);
        case 'object':
            break;
        default:
            throw new TypeError(`cannot write a ${typeof value} as JSON`);
    }
    if (Array.isArray(value))
        return '[' + value.map(v => v === undefined ? 'null' : stringifyJson(v)).join(',') + ']';
    const fields = [];
    for (const [k, v] of Object.entries(value)) {
        if (v !== undefined)
            fields.push(JSON.stringify(k) + ':' + stringifyJson(v));
    }
    return '{' + fields.join(',') + '}';
}
