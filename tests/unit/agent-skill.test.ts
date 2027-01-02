import {describe, expect, test} from 'vitest'
import {readFileSync, readdirSync} from 'node:fs'

// The Agent Skills in skills/ ship in the npm package (node_modules/threepipe/skills/<name>/SKILL.md).
// Frontmatter rules: https://agentskills.io/specification
const root = new URL('../../', import.meta.url)
const skills = readdirSync(new URL('skills/', root))

function frontmatter(text: string) {
    const m = text.match(/^---\n([\s\S]*?)\n---\n/)
    if (!m) return null
    const fields: Record<string, string> = {}
    for (const line of m[1].split('\n')) {
        const i = line.indexOf(':')
        if (i > 0 && !line.startsWith(' ')) fields[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
    return fields
}

describe('Agent Skills', () => {
    test('the threepipe skill exists', () => {
        expect(skills).toContain('threepipe')
    })

    test.each(skills)('%s has a valid name and description', (dir) => {
        const fields = frontmatter(readFileSync(new URL(`skills/${dir}/SKILL.md`, root), 'utf8'))
        expect(fields).not.toBeNull()
        const {name, description} = fields!
        expect(name).toBe(dir)
        expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
        expect(name.length).toBeLessThanOrEqual(64)
        expect(description.length).toBeGreaterThan(0)
        expect(description.length).toBeLessThanOrEqual(1024)
    })

    test('the npm package ships them', () => {
        const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
        expect(pkg.files).toContain('skills')
    })
})
