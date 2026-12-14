// The catalog's authors: a JSON array of {name, role, kind, url?, credit?} (Palash, 2026-12-05: "Yes, objects").
// - role: author | co-author | original (whose work this is a port or derivative of) | tool (what generated it)
// - kind: person | organisation | ai
// - credit: the source's own words for the contribution (Poly Haven's "All", "Photography", ...), when it has them
// Rows with an ai author get the tag ai-generated (only ai authors) or ai-assisted (with people).
// toAuthors() reads the older shape too (plain names, "Name (Role)" as Poly Haven credits read), so readers take both.

const ORGANISATIONS = new Set(['ambientCG', 'Poly Haven', 'threepipe', 'Khronos Group', 'Blender Foundation', 'Blender Studio', 'NASA', 'Cesium', 'MLIT', 'Smithsonian', 'Microsoft', 'Crytek',
    // studios the Khronos samples credit by their name
    'UX3D', '3DRT', 'UP3D', 'eye-candy.xyz', 'Hilo 3D', 'AsoboStudio', 'Asobo Studio', 'ft-lab'])
const AI = /\b(claude|gpt-?\d|chatgpt|gemini|llama|midjourney|stable diffusion|dall-?e|codex)\b/i

/** One author, from a name, a "Name (Role)" credit, or an object (filled in) */
export function toAuthor(a, role = 'author') {
    if (a && typeof a === 'object') {
        if (!a.name) throw new Error('an author needs a name: ' + JSON.stringify(a))
        return clean({name: a.name, role: a.role ?? role, kind: a.kind ?? kindOf(a.name), url: a.url, credit: a.credit})
    }
    // a copyright line (REUSE.toml): "2018 ctxwing", "© 2016 theblueturtle_": the year is credit, not the name
    const year = /^(?:copyright\s+|©\s*|\(c\)\s*)*((?:19|20)\d\d(?:\s*[-–]\s*(?:19|20)\d\d)?)\s+(.+)$/i.exec(String(a).trim())
    if (year) return {...toAuthor(year[2], role), credit: year[1]}
    const text = String(a).trim()
    const m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(text) // Poly Haven: "Rico Cilliers (All)"; "Daniel Greenheck (EZ-Tree)"
    const name = m ? m[1] : text, inner = m?.[2]
    if (inner && /^ez-tree$/i.test(inner)) return clean({name, role: 'tool', kind: 'person', url: 'https://github.com/dgreenheck/ez-tree', credit: inner})
    const r = !inner ? role : /^all$/i.test(inner) ? 'author' : 'co-author'
    return clean({name, role: r, kind: kindOf(name), credit: inner})
}
// a company or studio by its name: "Wayfair, LLC", "Analytical Graphics, Inc.", "UX3D GmbH", "Blender Studio"
const ORG = /\b(LLC|L\.L\.C\.|Inc\.?|Ltd\.?|Limited|GmbH|AG|S\.?A\.?|B\.?V\.?|Corp\.?|Corporation|Company|Co\.|Foundation|Group|Studios?|Labs?|Institute|University|Agency|Ministry|Consortium|Association)$/i
const kindOf = name => AI.test(name) ? 'ai' : ORGANISATIONS.has(name) || ORG.test(name.trim()) ? 'organisation' : 'person'
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''))

/** A row's authors as objects; `original` names whose work it ports (a manifest's port_of) */
export function toAuthors(list, {original} = {}) {
    const out = (list ?? []).flatMap(a => {
        if (typeof a !== 'string') return [toAuthor(a)]
        // a copyright year first ("2017 @AsoboStudio and @scurest"), kept as credit
        const y = /^((?:19|20)\d\d(?:\s*[-–]\s*(?:19|20)\d\d)?)\s+(.+)$/.exec(a.trim()), text = y ? y[2] : a.trim()
        // "Public" in a REUSE copyright line marks public domain: not an author
        if (/^public(\s+domain)?$/i.test(text)) return []
        // two handles in one credit are two authors
        const names = /^@\S+\s+and\s+@\S+$/.test(text) ? text.split(/\s+and\s+/).map(h => h.slice(1)) : [text]
        return names.map(n => y ? {...toAuthor(n), credit: y[1]} : toAuthor(n))
    })
    // no one credited with all of it (Poly Haven: Photography by one, modeling by another): they are its authors together
    if (out.length && !out.some(a => a.role === 'author')) for (const a of out) if (a.role === 'co-author') a.role = 'author'
    // the original of a port: "mrdoob, Codevember 2026 / 18" is the person and their work
    for (const o of [original ?? []].flat()) {
        if (!o) continue
        const [name, ...work] = typeof o === 'string' ? o.split(/,\s*/) : [o]
        const a = typeof o === 'string' ? {...toAuthor(name, 'original'), ...work.length ? {credit: work.join(', ')} : {}} : toAuthor(o, 'original')
        if (!out.some(b => b.name === a.name)) out.push(a)
    }
    return out
}

/** The tags an authors list gives: ai-generated when every author is ai, ai-assisted when some are */
export function aiTags(authors) {
    const ai = authors.filter(a => a.kind === 'ai').length
    return !ai ? [] : ai === authors.length ? ['ai-generated'] : ['ai-assisted']
}

/** The names as one line, roles that aren't plain authorship in brackets: "Rico Cilliers, EZ-Tree by Daniel Greenheck (tool)" */
export function authorsText(authors) {
    return toAuthors(authors).map(a => a.role === 'author' ? a.name : `${a.name} (${a.role === 'original' ? 'original' : a.role})`).join(', ')
}
