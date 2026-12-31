// Reads the string literals of Rust source (normal and raw strings; comments and char literals skipped).

/** The string literals of Rust source (normal and raw strings; comments and char literals skipped) */
export function literals(src) {
    const out = []
    let i = 0
    while (i < src.length) {
        if (src.startsWith('//', i)) {
            const j = src.indexOf('\n', i)
            i = j < 0 ? src.length : j
            continue
        }
        if (src.startsWith('/*', i)) {
            const j = src.indexOf('*/', i + 2)
            i = j < 0 ? src.length : j + 2
            continue
        }
        const raw = /^r(#*)"/.exec(src.slice(i, i + 10))
        if (raw && (i === 0 || !/[A-Za-z0-9_]/.test(src[i - 1]))) {
            const close = '"' + raw[1]
            const start = i + raw[0].length
            const end = src.indexOf(close, start)
            out.push(src.slice(start, end))
            i = end + close.length
            continue
        }
        if (src[i] === '\'') {
            const m = /^'(\\.|[^\\'])'/.exec(src.slice(i, i + 4))
            i += m ? m[0].length : 1
            continue
        }
        if (src[i] === '"') {
            let j = i + 1, buf = ''
            while (src[j] !== '"') {
                if (src[j] !== '\\') {
                    buf += src[j++]
                    continue
                }
                const e = src[j + 1]
                const simple = {n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', '"': '"', '\'': '\''}
                if (e in simple) {
                    buf += simple[e]
                    j += 2
                } else if (e === '\n') {
                    j += 2
                    while (' \t\n\r'.includes(src[j])) j++
                } else if (e === 'u') {
                    const k = src.indexOf('}', j)
                    buf += String.fromCodePoint(parseInt(src.slice(j + 3, k), 16))
                    j = k + 1
                } else if (e === 'x') {
                    buf += String.fromCharCode(parseInt(src.slice(j + 2, j + 4), 16))
                    j += 4
                } else {
                    buf += e
                    j += 2
                }
            }
            out.push(buf)
            i = j + 1
            continue
        }
        i++
    }
    return out
}


/** The literal that starts at or after `i` in `src` (the first `"` or `r#"`): its value and the index after it */
export function literalAt(src, i) {
    const m = /r(#*)"|"/.exec(src.slice(i))
    if (!m) throw new Error('no literal after ' + i)
    const at = i + m.index
    const [value] = literals(src.slice(at))
    let end = at + 1
    if (m[0] !== '"') end = src.indexOf('"' + m[1], at + m[0].length) + 1 + m[1].length
    else {
        while (src[end] !== '"') end += src[end] === '\\' ? 2 : 1
        end++
    }
    return {value, end}
}
