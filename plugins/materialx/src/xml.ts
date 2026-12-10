/**
 * An element of an XML document, see {@link parseXml}.
 */
export interface XmlElement {
    /** The tag name, like `nodegraph` */
    tag: string
    /** The attributes, with the entities decoded */
    attrs: Record<string, string>
    /** The child elements, in document order. Text, comments and processing instructions are not kept */
    children: XmlElement[]
}

const entities: Record<string, string> = {lt: '<', gt: '>', amp: '&', quot: '"', apos: '\''}

/**
 * Decodes the XML entities in an attribute value: the five named ones and the numeric ones (`&#10;`, `&#x41;`).
 * An unknown entity is kept as it is.
 */
export function decodeXmlEntities(value: string): string {
    if (!value.includes('&')) return value
    return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
        if (e[0] === '#') {
            const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
            return Number.isFinite(code) ? String.fromCodePoint(code) : m
        }
        return entities[e] ?? m
    })
}

const nameRE = /[^\s/>=]+/y
const spaceRE = /\s*/y
const attrValueRE = /"([^"]*)"|'([^']*)'/y

/**
 * Parses an XML document into its element tree. Small and dependency free (no `DOMParser`), so it also runs in Node.js.
 * Enough for MaterialX: elements, attributes, comments, CDATA, the XML declaration and a DOCTYPE; text content is skipped.
 * Throws on malformed markup (an unclosed tag, a mismatched end tag, an attribute without a quoted value).
 * @param text - the XML text
 * @returns the root element
 */
export function parseXml(text: string): XmlElement {
    const stack: XmlElement[] = []
    let root: XmlElement | undefined
    let i = 0
    const n = text.length
    const fail = (msg: string): never => {
        const line = text.slice(0, i).split('\n').length
        throw new Error(`XML: ${msg} (line ${line})`)
    }
    const skipTo = (end: string, what: string) => {
        const j = text.indexOf(end, i)
        if (j < 0) fail(`unclosed ${what}`)
        i = j + end.length
    }
    while (i < n) {
        const lt = text.indexOf('<', i)
        if (lt < 0) break
        i = lt
        if (text.startsWith('<!--', i)) { skipTo('-->', 'comment'); continue }
        if (text.startsWith('<![CDATA[', i)) { skipTo(']]>', 'CDATA'); continue }
        if (text.startsWith('<?', i)) { skipTo('?>', 'processing instruction'); continue }
        if (text.startsWith('<!', i)) { skipTo('>', 'declaration'); continue }
        if (text[i + 1] === '/') {
            i += 2
            nameRE.lastIndex = i
            const m = nameRE.exec(text)
            if (!m) return fail('bad end tag')
            const top = stack.pop()
            if (!top || top.tag !== m[0]) fail(`end tag </${m[0]}> does not match <${top?.tag ?? ''}>`)
            i = nameRE.lastIndex
            skipTo('>', 'end tag')
            continue
        }
        i++
        nameRE.lastIndex = i
        const tagMatch = nameRE.exec(text)
        if (!tagMatch) return fail('bad start tag')
        i = nameRE.lastIndex
        const el: XmlElement = {tag: tagMatch[0], attrs: {}, children: []}
        let selfClosing = false
        for (;;) {
            spaceRE.lastIndex = i
            spaceRE.exec(text)
            i = spaceRE.lastIndex
            if (i >= n) fail(`unclosed tag <${el.tag}>`)
            if (text[i] === '>') { i++; break }
            if (text[i] === '/' && text[i + 1] === '>') { i += 2; selfClosing = true; break }
            nameRE.lastIndex = i
            const nm = nameRE.exec(text)
            if (!nm) fail(`bad attribute in <${el.tag}>`)
            i = nameRE.lastIndex
            spaceRE.lastIndex = i
            spaceRE.exec(text)
            i = spaceRE.lastIndex
            if (text[i] !== '=') fail(`attribute ${nm![0]} in <${el.tag}> has no value`)
            i++
            spaceRE.lastIndex = i
            spaceRE.exec(text)
            i = spaceRE.lastIndex
            attrValueRE.lastIndex = i
            const vm = attrValueRE.exec(text)
            if (!vm) fail(`attribute ${nm![0]} in <${el.tag}> has no quoted value`)
            i = attrValueRE.lastIndex
            el.attrs[nm![0]] = decodeXmlEntities(vm![1] ?? vm![2])
        }
        const parent = stack[stack.length - 1]
        if (parent) parent.children.push(el)
        else if (!root) root = el
        else fail('more than one root element')
        if (!selfClosing) stack.push(el)
    }
    if (stack.length) fail(`unclosed tag <${stack[stack.length - 1].tag}>`)
    if (!root) throw new Error('XML: no root element')
    return root
}

/**
 * Writes an element tree as XML text (the inverse of {@link parseXml}), with two spaces of indent.
 */
export function writeXml(el: XmlElement, indent = ''): string {
    const attrs = Object.entries(el.attrs).map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}"`).join('')
    if (!el.children.length) return `${indent}<${el.tag}${attrs} />`
    return `${indent}<${el.tag}${attrs}>\n${el.children.map(c => writeXml(c, indent + '  ')).join('\n')}\n${indent}</${el.tag}>`
}
