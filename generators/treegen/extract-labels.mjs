// The labels, steps, units and sections of TreeGen Studio's recipe fields, read from its editor's `field(section,
// 'Label', 'key', step, 'unit')` and `slider(section, 'Label', 'key', step)` calls (and `const section = section(root, 'Title', …)`), into labels.json. The editor
// is not in the npm package, so this reads a checkout of the same release:
//   npm run labels -- <ProcThreeTree checkout at the pinned tag>
import fs from 'node:fs'
import path from 'node:path'

const dir = path.join(process.argv[2] ?? '', 'editor')
if (!fs.existsSync(dir)) throw new Error('give a ProcThreeTree checkout (with editor/)')
const labels = {}
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
    const code = fs.readFileSync(path.join(dir, file), 'utf8')
    const sections = Object.fromEntries([...code.matchAll(/const\s+(\w+)\s*=\s*section\(\s*\w+\s*,\s*'([^']+)'/g)].map(m => [m[1], m[2]]))
    // field(shape, 'Spread', 'spread', 0.01, '×') and slider(shape, 'Lobes', 'leafLobes', 1, 5) (the leaf designer's),
    // or a label chosen by a condition: the first one
    for (const m of code.matchAll(/\b(?:field|slider)\(\s*(\w+)\s*,\s*(?:'([^']+)'|\w+\s*\?\s*'([^']+)'\s*:\s*'[^']+')\s*,\s*'(\w+)'(?:\s*,\s*([0-9.]+))?(?:\s*,\s*'([^']*)')?/g)) {
        const [, section, label, conditional, key, step, unit] = m
        if (labels[key]) continue // the first place it is shown
        const isSlider = m[0].startsWith('slider')
        labels[key] = {label: label ?? conditional, ...step ? {step: +step} : {}, ...unit && !isSlider ? {unit} : {}, ...sections[section] ? {section: sections[section]} : {}}
    }
}
fs.writeFileSync(new URL('./labels.json', import.meta.url), JSON.stringify(labels, null, 2) + '\n')
console.log(Object.keys(labels).length, 'fields')
