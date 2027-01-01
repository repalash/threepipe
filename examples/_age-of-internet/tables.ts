/** Shows the tables of `data.ts` as a page. Nothing is written twice: what is here is what the game runs on */
import {AGES, BUILDINGS, plots, FLOWS, Flow, GOODS, Needs, NPCS, PLACES, PLAN, ROLES, TRADES, ResourceId, RESOURCES, SIZES, TICKS, TypeId, TYPES, WISHES, Stuff, What} from './data.js'
import {things, trait} from './engine.js'

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const nameOf = (w: What) => (w in RESOURCES ? RESOURCES[w as ResourceId] : TYPES[w as TypeId]).name
const light = (color: string) => parseInt(color.slice(1, 3), 16) * 0.3 + parseInt(color.slice(3, 5), 16) * 0.6 + parseInt(color.slice(5, 7), 16) * 0.1 > 150
const pill = (w: What, n?: number | string, name = nameOf(w)) => {
    const color = trait(w, 'color') ?? '#a9b1b3'
    return `<span class="pill" style="background:${color};color:${light(color) ? '#10201f' : '#fff'}">${n !== undefined ? n + ' ' : ''}${esc(name)}</span>`
}
const pills = (a: Needs) => Object.entries(a).map(([k, n]) => pill(k as What, n)).join(' ') || '<span class="none">Nothing</span>'
const seconds = (ticks: number) => `${Math.round(ticks / TICKS)} s`
const row = (cells: string[]) => `<tr><th scope="row">${cells[0]}</th>${cells.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`
const table = (heads: string[], rows: string[][], wide = false) => `<div class="scroll"><table${wide ? ' class="wide"' : ''}><thead><tr>${heads.map(h => h ? `<th scope="col">${esc(h)}</th>` : '<td></td>').join('')}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`

// ── the page ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const flows = Object.entries(FLOWS) as [string, Flow][], long = (f: Flow) => seconds(f.steps.reduce((a, o) => a + o.ticks, 0)), ageOf = (age?: number) => age ? `From the ${AGES[age].name} on` : 'From the start'
/** What only a company does, and what the neighbours do at home */
const ours = Object.values(ROLES).flatMap(o => o.does) as string[], tradeName = (k: string) => ({none: 'No work', cafe: 'Café owner', cinema: 'Cinema owner'} as Record<string, string>)[k] ?? k[0].toUpperCase() + k.slice(1)
const makes = (which: (id: string) => boolean) => table(['', 'What becomes what', 'Time'], flows.filter(([id]) => which(id)).map(([id, f]) => [esc(f.does), `<div class="flow">${pills(f.takes)}<i>→</i>${id === 'raise' ? '<span class="pill scale">A stand</span>' : id === 'connect' ? '<span class="pill scale">A piece of the way</span>' : pills(f.gives)}</div>`, long(f)]))
const improvements = things('improvements') as ResourceId[]

const takes = (o: Stuff = {}) => Object.entries(o).filter(([, n]) => n).map(([k, n]) => `, ${n} ${k}`).join('')
document.getElementById('all')!.innerHTML = `
<h2>The chain</h2><p>Somebody brings metal, wires and chips from the scrap heaps, somebody makes computers from them, and somebody sells them at a stand. The times are for normal speed.</p>${makes(id => ours.includes(id))}
<h2>Roles</h2><p>Everybody in your company can have one, you too. They do the first of its jobs that can be done, day after day, until you give them another role.</p>${table(['', 'Does', 'When'], Object.values(ROLES).map(o => [esc(o.name), esc(o.says), ageOf(o.age)]))}
<h2>What you can buy</h2><p>It is there at once, and the cash goes to the people around you. Tap a stand or an office of yours to make it bigger.</p>${table(['', 'Costs', 'What it does', 'When'], [...Object.values(GOODS).map(o => [esc(o.name), `${o.price} cash${takes(o.takes)}`, esc(o.says), 'As often as you like']), ...improvements.map(k => [esc(nameOf(k)), `${trait(k, 'price')} cash${takes(trait(k, 'takes'))}`, esc(RESOURCES[k].says), ageOf(trait(k, 'from'))])])}
<h2>How big they get</h2>${table(['', 'Costs', 'Holds'], [...SIZES.stand.map(o => [esc(o.name), o.price ? `${o.price} cash and ${o.takes.metal} metal more` : `${GOODS.stand.price} cash, ${GOODS.stand.takes!.metal} metal`, `${o.shelves} computers`]), ...SIZES.office.map((o, i) => [esc(o.name), !i ? 'Yours, when you begin in the garage' : `${i === 1 ? `${GOODS.office.price} cash, ${GOODS.office.takes!.metal} metal. Or, from a small one, ` : ''}${o.price} cash and ${o.takes.metal} metal more`, `Tables for ${o.tables} people, ${PLACES.metal.room * o.room} of metal, wires and chips each, ${PLACES.done.room * o.room} computers`]), ...SIZES.hall.map(o => [esc(o.name), o.price ? `${o.price} cash and ${o.takes.metal} metal more` : `${GOODS.hall.price} cash, ${GOODS.hall.takes!.metal} metal, ${GOODS.hall.takes!.chips} chips`, `${o.racks} servers`])])}
<h2>Ages</h2>${table(['', 'Costs', 'What is new', 'What people want'], AGES.map((o, i) => [esc(o.name), o.costs.cash ? `${o.costs.cash} cash${takes({chips: o.costs.chips})}` : 'You begin here', esc(o.news || 'Computers'), WISHES.filter(w => (w.age ?? 0) === i).map(w => `${pill(w.what)} ${trait(w.what, 'price')} cash`).join('') || 'The same, and to be online']))}
<h2>What people live on</h2><p>They buy from each other too. That is where their cash comes from.</p>${table(['', 'So many', 'Makes', 'For'], Object.entries(TRADES).map(([k, o]) => [tradeName(k), String(NPCS.filter(n => n.trade === k).length), o.craft ? pills(FLOWS[o.craft].gives) : '–', o.craft ? `${trait(Object.keys(FLOWS[o.craft].gives)[0] as ResourceId, 'price')} cash` : '–']))}
<h2>Where people live</h2>${table(['', 'So many', 'Floors', 'People on each floor'], Object.values(BUILDINGS).map(o => [esc(o.name), String(plots(o.letter).length), String(o.floors), String(o.family)]))}
<h2>Where things are</h2>${table(['', 'Room for', 'At the start'], Object.values(PLACES).map(o => [esc(o.name), String(o.room), pills(o.start ?? {})]))}
<h2>The field</h2><p>A letter for each plot, straight from the code: H a house, B a block of flats, L your open ground, Y your garage, O your office, W the house of your workers, P a garden with a pond, F one with flowers, M a cinema, C a café, T a scrap heap with some of everything, I one with metal, V one with wires, J one with chips. A dot is trees.</p><pre class="plan">${PLAN.map(l => [...l].join(' ')).join('\n')}</pre>`
