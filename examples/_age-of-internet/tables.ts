/** Shows the tables of `data.ts` as a page. Nothing is written twice: what is here is what the game runs on */
import {ATTRIBUTES, FLOWS, Flow, HOUR, Needs, NPCS, PEOPLE, PLACES, ResourceId, RESOURCES, TICKS, TypeId, TYPES, VISITORS, What} from './data.js'
import {groups, kinds, trait} from './engine.js'

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const nameOf = (w: What) => (w in RESOURCES ? RESOURCES[w as ResourceId] : TYPES[w as TypeId]).name
const flows = Object.values(FLOWS) as Flow[], items = Object.keys(RESOURCES) as ResourceId[], types = Object.keys(TYPES) as TypeId[]
const light = (color: string) => parseInt(color.slice(1, 3), 16) * 0.3 + parseInt(color.slice(3, 5), 16) * 0.6 + parseInt(color.slice(5, 7), 16) * 0.1 > 150
const pill = (w: What, n?: number | string) => {
    const color = trait(w, 'color') ?? '#a9b1b3'
    return `<span class="pill" style="background:${color};color:${light(color) ? '#10201f' : '#fff'}">${n !== undefined ? n + ' ' : ''}${esc(nameOf(w))}</span>`
}
const pills = (a: Needs) => Object.entries(a).map(([k, n]) => pill(k as What, n)).join(' ') || '<span class="none">Nothing</span>'
const seconds = (ticks: number) => `${Math.round(ticks / TICKS)} s`
const clock = (h: number) => `${Math.floor(h) % 24}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`
const row = (cells: string[]) => `<tr><th scope="row">${cells[0]}</th>${cells.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`
const table = (heads: string[], rows: string[][], wide = false) => `<div class="scroll"><table${wide ? ' class="wide"' : ''}><thead><tr>${heads.map(h => h ? `<th scope="col">${esc(h)}</th>` : '<td></td>').join('')}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`

// ── types: a tree ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The way up the tree, and what else it is in */
const way = (w: What): TypeId[] => groups(w).length ? [...way(groups(w)[0]), groups(w)[0]] : []
const also = (w: What) => groups(w).length > 1 && `also in ${groups(w).slice(1).map(nameOf).join(', ')}`
const says = (w: What) => {
    const o = w in RESOURCES ? RESOURCES[w as ResourceId] : TYPES[w as TypeId]
    return [o.price && `${o.price} cash${(trait(w, 'pack') ?? 1) > 1 ? ` for ${trait(w, 'pack')}` : ''}`, o.speeds && `whoever owns one works ${o.speeds} times as fast`, also(w)].filter(Boolean).join(', ')
}
const branch = (inside?: TypeId): string => {
    const all: What[] = [...types.filter(t => groups(t)[0] === inside), ...inside ? items.filter(r => groups(r)[0] === inside) : []]
    return all.length ? `<ul>${all.map(w => `<li>${w in RESOURCES ? pill(w) : `<b>${esc(nameOf(w))}</b>`} <small>${esc(says(w))}</small>${w in RESOURCES ? '' : branch(w as TypeId)}</li>`).join('')}</ul>` : ''
}

// ── resources ────────────────────────────────────────────────────────────────────────────────────────────────────────

const asks = (needs: Needs, r: ResourceId) => kinds(r).some(k => k in needs)
function comesFrom(r: ResourceId): string {
    const places = Object.values(PLACES).filter(p => p.start?.[r]).map(p => `${p.start![r]} at the start: ${p.name.toLowerCase()}`), work = flows.filter(f => f.kind === 'make' && r in f.gives).map(f => f.does)
    return [...work, ...places, ...r === 'cash' ? ['Selling. New cash comes with visitors from the town'] : []].join('. ')
}
const usedFor = (r: ResourceId) => [...flows.filter(f => f.kind !== 'move' && asks(f.takes, r)).map(f => f.does), ...r === 'cash' ? ['Paying'] : trait(r, 'price') ? ['Selling'] : []].join('. ')

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const one = NPCS[0], {life} = one, craft = FLOWS[one.craft], ownsOne = {...PEOPLE[one.kind].owns, ...one.owns}
const you = 'You decide'
const people = [
    ['Controlled by', 'You', 'The game, after the plan of a day'],
    ['How many', '1', `${NPCS.length} (${NPCS.map(n => esc(n.name)).join(', ')})`],
    ['Owns at the start', pills(PEOPLE.main.owns), pills(ownsOne)],
    ...Object.values(ATTRIBUTES).map(a => [a.name, `${a.least} to ${a.most}`, `${a.least} to ${a.most}`]),
    ['Work speed', 'From the attributes', `The same, times ${TYPES.computers.speeds} with a computer`],
    ['Makes', pills(FLOWS.build.gives), `${pills(craft.gives)} in ${seconds(craft.steps.reduce((a, o) => a + o.ticks, 0))}`],
    ['Sure about a computer', '–', `After looking ${one.sure === 1 ? 'once' : one.sure + ' times'}`],
    ['Gets up', you, clock(life.wakes)], ['Goes out', you, life.out.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', ')], ['Has dinner', you, clock(life.dinner)],
    ['After dinner', you, life.evening === 'works' ? 'Works on' : 'Rests'], ['Goes to bed', you, clock(life.sleeps)],
]

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const flowRows = (Object.entries(FLOWS) as [string, Flow][]).map(([id, f]) => {
    if (f.kind === 'move') return [esc(f.does), `<div class="flow">${pill(f.what)}<i>${esc(PLACES[f.from].name)} → ${esc(PLACES[f.to].name)}</i></div>`, 'One at a time']
    if (f.kind === 'use') return [esc(f.does), `<div class="flow">${pills(f.takes)}<i>→</i>${Object.entries(f.adds).map(([k, n]) => `<span class="pill scale">+${n} ${esc(ATTRIBUTES[k as keyof typeof ATTRIBUTES].name)}</span>`).join(' ')}</div>`, seconds(f.ticks)]
    return [esc(f.does), `<div class="flow">${pills(f.takes)}<i>→</i>${id === 'stand' ? '<span class="pill scale">The stand</span>' : pills(f.gives)}</div>`, seconds(f.steps.reduce((a, o) => a + o.ticks, 0))]
})

document.getElementById('all')!.innerHTML = `
<h2>Types of resources</h2><p>A type is a group. It can be inside another one, and something can be in several. What is true for a type is true for everything in it.</p><div class="tree">${branch()}</div>
<h2>Resources</h2>${table(['', 'Type', 'Price', 'Comes from', 'Used for'], items.map(r => [pill(r), esc([way(r).map(nameOf).join(' › '), also(r)].filter(Boolean).join(', ')), trait(r, 'price') ? `${trait(r, 'price')} cash${(trait(r, 'pack') ?? 1) > 1 ? ` for ${trait(r, 'pack')}` : ''}` : '–', esc(comesFrom(r)), esc(usedFor(r))]), true)}
<h2>Attributes</h2><p>Scales that every person has.</p>${table(['', 'Scale', 'Every hour', 'Work speed'], Object.values(ATTRIBUTES).map(a => [esc(a.name), `${a.least} to ${a.most}, starts at ${a.start}`, `${a.perHour > 0 ? '+' : ''}${Math.round(a.perHour * 10) / 10}`, a.speed.map(([v, s]) => `${s * 100}% at ${v}`).join(', ')]))}
<h2>People</h2><p>${esc(PEOPLE.npc1.name)} stands for everybody else. The numbers are the ones of ${esc(one.name)}.</p>${table(['', PEOPLE.main.name, PEOPLE.npc1.name], people)}
<h2>Flows</h2><p>What turns one thing into another. The times are for normal speed.</p>${table(['', 'What happens', 'Time'], flowRows)}
<h3>Buying and selling</h3><p>Everything with a price can be bought from whoever makes it. Visitors bring ${PEOPLE.visitor.owns.cash} cash each, come between ${VISITORS.from}:00 and ${VISITORS.to}:00, and buy up to ${VISITORS.buys} things. One hour is ${HOUR / TICKS} seconds.</p>`
