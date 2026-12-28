/** Shows the tables of `data.ts` as a page. Nothing is written twice: what is here is what the game runs on */
import {AGES, BUILDINGS, Opens, plots, FLOWS, Flow, HOUR, Needs, NPCS, PEOPLE, PLACES, PLAN, ROLES, TRADES, ResourceId, RESOURCES, ROUTINES, TICKS, TIME, TypeId, TYPES, WISHES, What, WORKDAY, WORKERS, Make} from './data.js'
import {amount, groups, kinds, levels as levelsOf, trait, whenOf, things} from './engine.js'

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const nameOf = (w: What) => (w in RESOURCES ? RESOURCES[w as ResourceId] : TYPES[w as TypeId]).name
const flows = Object.values(FLOWS) as Flow[], items = Object.keys(RESOURCES) as ResourceId[], types = Object.keys(TYPES) as TypeId[]
const light = (color: string) => parseInt(color.slice(1, 3), 16) * 0.3 + parseInt(color.slice(3, 5), 16) * 0.6 + parseInt(color.slice(5, 7), 16) * 0.1 > 150
const pill = (w: What, n?: number | string, name = nameOf(w)) => {
    const color = trait(w, 'color') ?? '#a9b1b3'
    return `<span class="pill" style="background:${color};color:${light(color) ? '#10201f' : '#fff'}">${n !== undefined ? n + ' ' : ''}${esc(name)}</span>`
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
    if (w !== 'skills' && 'opens' in o && o.opens) return 'opens ' + (o.opens as Opens[]).map(k => 'at' in k ? `at ${k.at}:00` : 'low' in k ? `at ${nameOf(k.low).toLowerCase()} ${k.to}` : 'high' in k ? `with ${k.to} ${nameOf(k.high).toLowerCase()}` : `when you find somebody who sells ${nameOf(k.found).toLowerCase()}`).join(' or ')
    if (w === 'skills') return 'one learns them by doing. The number is how often'
    return [o.price && `${o.price} cash${(trait(w, 'pack') ?? 1) > 1 ? ` for ${trait(w, 'pack')}` : ''}`, o.speeds && `whoever owns one works ${o.speeds} times as fast`, o.personal && 'what everybody has a level of'].filter(Boolean).join(', ')
}
/** A thing is shown in each of its groups. In people it goes by the name of its level */
const leaf = (r: ResourceId, inside: TypeId) => {
    const level = trait(inside, 'personal') && trait(r, 'level')
    return `<li>${pill(r, undefined, level || undefined)} <small>${esc(level && groups(r)[0] !== inside ? `how much ${nameOf(r).toLowerCase()} somebody has` : says(r))}</small></li>`
}
const branch = (inside?: TypeId): string => {
    const inner = types.filter(t => groups(t)[0] === inside).map(t => `<li><b>${esc(nameOf(t))}</b> <small>${esc(says(t))}</small>${branch(t)}</li>`), leaves = inside ? items.filter(r => groups(r).includes(inside)).map(r => leaf(r, inside)) : []
    return inner.length + leaves.length ? `<ul>${[...inner, ...leaves].join('')}</ul>` : ''
}

// ── resources ────────────────────────────────────────────────────────────────────────────────────────────────────────

const asks = (needs: Needs, r: ResourceId) => kinds(r).some(k => k in needs)
function comesFrom(r: ResourceId): string {
    const places = Object.values(PLACES).filter(p => p.start?.[r]).map(p => `${p.start![r]} at the start: ${p.name.toLowerCase()}`), work = flows.filter(f => f.kind === 'make' && r in f.gives).map(f => f.does)
    return [...work, ...places, ...r === 'cash' ? ['Selling'] : r === 'energy' ? ['Sleeping, and a little from resting'] : []].join('. ')
}
const usedFor = (r: ResourceId) => [...flows.filter(f => f.kind === 'make' && asks(f.takes, r)).map(f => f.does), ...r === 'cash' ? ['Paying'] : trait(r, 'speedAt') ? ['Working fast'] : trait(r, 'walkAt') ? ['Walking fast'] : trait(r, 'price') ? ['Selling'] : []].join('. ')

// ── levels ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const levels = levelsOf('person')
const byHour = (r: ResourceId, up: boolean) => {
    const o = trait(r, 'perHour'), all = o === undefined ? [] : typeof o === 'number' ? [['every hour', o] as const] : Object.entries(o).map(([k, n]) => [`an hour ${k}`, n] as const)
    return all.filter(([, n]) => n > 0 === up).map(([k, n]) => `${n > 0 ? '+' : '−'}${Math.abs(n)} ${k}`)
}
const by = (f: Flow, r: ResourceId, up: boolean) => f.kind === 'make' && (up ? r in f.gives && `+${f.gives[r]} ${f.does.toLowerCase()}` : asks(f.takes, r) && `−${Object.entries(f.takes).find(([k]) => kinds(r).includes(k as What))![1]} ${f.does.toLowerCase()}`)
const line = (l: [number, number][] | undefined, what: string) => l ? [`${what} ${l.map(([v, n]) => `${n * 100}% at ${v}`).join(', ')}`] : []
const levelRows = levels.map(r => [
    pill(r, undefined, trait(r, 'level')), trait(r, 'most') ? `0 to ${trait(r, 'most')}` : 'No limit',
    [...flows.map(f => by(f, r, true)).filter(Boolean), ...byHour(r, true), ...r === 'cash' ? ['Selling something'] : []].join('<br>'),
    [...byHour(r, false), ...flows.map(f => by(f, r, false)).filter(Boolean), ...r === 'cash' ? ['Buying something'] : []].join('<br>'),
    [...line(trait(r, 'speedAt'), 'Work speed'), ...line(trait(r, 'walkAt'), 'Walking speed'), ...r === 'energy' ? ['No work at 0'] : r === 'cash' ? ['Nothing to buy food with'] : r === 'fed' ? ['At 0 with no food left the game is over'] : []].join('<br>'),
])

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const tradeName = (trade: string) => ({none: 'No work', cafe: 'Café owner', cinema: 'Cinema owner'} as Record<string, string>)[trade] ?? trade[0].toUpperCase() + trade.slice(1)
const one = NPCS.find(n => n.trade === 'writer')!, {life} = one, craft = FLOWS[one.craft!] as Make, ownsOne = {...PEOPLE[one.kind].owns, ...one.owns}
const you = 'You decide', itemsOf = (a: Needs): Needs => Object.fromEntries(Object.entries(a).filter(([k]) => !trait(k as What, 'personal')))
const people = [
    ['Controlled by', 'You', 'The game, after the plan of a day'],
    ['How many', '1', `${NPCS.filter(n => n.kind === 'npc1').length}, and ${NPCS.filter(n => n.kind === 'npc2').length} of ${PEOPLE.npc2.name}`],
    ...levels.map(k => [`${trait(k, 'level')} at the start`, String(amount(PEOPLE.main.owns, k)), String(amount(ownsOne, k))]),
    ['Items at the start', pills(itemsOf(PEOPLE.main.owns)), pills(itemsOf(ownsOne))],
    ['Work speed', 'From the food level', `The same, times ${TYPES.computers.speeds} with a computer`],
    ['Makes', pills(FLOWS.build.gives), `${pills(craft.gives)} in ${seconds(craft.steps.reduce((a, o) => a + o.ticks, 0))}`],
    ['Buys from you', '–', 'When you have answered all their questions well, and they have the cash'],
    ['Gets up', you, clock(life.wakes)], ['Goes out', you, life.out.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', ')], ['Has dinner', you, clock(life.dinner)],
    ['After dinner', you, life.evening === 'works' ? 'Works on' : 'Rests'], ['Goes to bed', you, clock(life.sleeps)],
]

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const flowRows = (Object.entries(FLOWS) as [string, Flow][]).map(([id, f]) => {
    const learns = f.teaches ? `<br><i>Teaches: ${esc(nameOf(f.teaches))}${f.lasts ? '. Lasts' : ''}</i>` : ''
    if (f.kind === 'move') return [esc(f.does), `<div class="flow">${pill(f.what)}<i>${esc(PLACES[f.from].name)} → ${esc(PLACES[f.to].name)}</i></div>${learns}`, 'One each time']
    if (f.kind === 'act') return [esc(f.does), `<div class="flow">${pills(f.takes)}<i>→</i>${pills(f.gives)}</div>${learns}`, esc(f.time)]
    return [esc(f.does), `<div class="flow">${pills(f.takes)}<i>→</i>${id === 'stand' ? '<span class="pill scale">The stand</span>' : pills(f.gives)}</div>${learns}`, seconds(f.steps.reduce((a, o) => a + o.ticks, 0))]
})

document.getElementById('all')!.innerHTML = `
<h2>Everything is an item</h2><p>Items are in groups, and groups can be in other groups. An item can be in several. What is true for a group is true for everything in it.</p><div class="tree">${branch()}</div>
<h2>Levels</h2><p>What every person has some of.</p>${table(['', 'Scale', 'Goes up', 'Goes down', 'When it is low'], levelRows, true)}
<h2>Items</h2>${table(['', 'Group', 'Price', 'Comes from', 'Used for'], items.filter(r => !trait(r, 'personal') || trait(r, 'level') && groups(r)[0] !== 'person').map(r => [pill(r), esc([way(r).map(nameOf).join(' › '), also(r)].filter(Boolean).join(', ')), trait(r, 'price') ? `${trait(r, 'price')} cash${(trait(r, 'pack') ?? 1) > 1 ? ` for ${trait(r, 'pack')}` : ''}` : '–', esc(comesFrom(r)), esc(usedFor(r))]), true)}
<h2>People</h2><p>${esc(PEOPLE.npc1.name)} stands for everybody who has work, ${esc(PEOPLE.npc2.name)} for those who have none. The numbers are the ones of ${esc(one.name)}, a ${one.trade}.</p>${table(['', PEOPLE.main.name, PEOPLE.npc1.name], people)}
<h2>What people live on</h2>${table(['', 'So many', 'Makes', 'Sells it at', 'Goes out'], (Object.entries(TRADES)).map(([k, o]) => [tradeName(k), String(NPCS.filter(n => n.trade === k).length), o.craft ? pills((FLOWS[o.craft] as Make).gives) : '–', o.runs ? `Their ${o.runs === 'cafe' ? 'café' : 'cinema'}` : o.craft ? 'Their house' : '–', o.out ? (o.turns ? 'By turns: ' : '') + o.out.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', ') : 'By day and in the evening']), true)}
<h2>Where people live</h2><p>A family lives on each floor, and shares its food.</p>${table(['', 'So many', 'Floors', 'People on each floor', 'People in all'], Object.values(BUILDINGS).map(o => [esc(o.name), String(plots(o.letter).length), String(o.floors), String(o.family), String(plots(o.letter).length * o.floors * o.family)]), true)}
<h2>The field</h2><p>A letter for each plot, straight from the code: H a house, B a block of flats, L your open ground, Y your garage, O your office, W the house of your workers, P a garden with a pond, F one with flowers, M a cinema, C a café, T a scrap heap. A dot is trees.</p><pre class="plan">${PLAN.map(l => [...l].join(' ')).join('\n')}</pre>
<h2>Flows</h2><p>What turns items into others, or carries them. What lasts becomes the main character’s task: it goes on with that until you want something else, and waits when it cannot. The others are done once, and then it goes back to its task. The times are for normal speed.</p>${table(['', 'What happens', 'Time'], flowRows)}
<h2>Roles</h2><p>Each worker has one. They do the first of its jobs that can be done, and go on until you give them another role.</p>${table(['', 'Does', 'Jobs, the first one first'], Object.values(ROLES).map(o => [esc(o.name), esc(o.says) + (o.age ? ` From the ${esc(AGES[o.age].name)} on.` : ''), o.does.map(k => esc(FLOWS[k].does)).join('<br>')]))}
<h2>Ages</h2><p>What it costs goes to the people around you. What is new is there from that age on.</p>${table(['', 'Costs', 'What one can make', 'What people want'], AGES.map((o, i) => [esc(o.name), Object.keys(o.costs).length ? pills(o.costs) : 'You begin here', i ? Object.values(FLOWS as Record<string, Flow>).filter(f => f.kind === 'make' && f.age === i).map(f => pills((f as Make).gives)).join('') : 'Everything else', WISHES.filter(w => (w.age ?? 0) === i).map(w => pills({[w.what]: 1} as Needs) + (w.instead ? ` in place of ${nameOf(w.instead).toLowerCase()}` : '')).join(', ')]), true)}
<h2>Routines</h2><p>What the main character does without being told, when something happens. After it, the task goes on. Each can be paused, removed and added again.</p>${table(['', 'Does', 'Added'], (Object.values(ROUTINES)).map(o => [esc(whenOf(o)), o.does === 'answer' ? 'Says any of the answers' : esc((FLOWS[o.does] as Flow).does), o.after ? `After the first time: ${esc(nameOf(o.after).toLowerCase())}` : 'At the start']), true)}
<h2>The day of a worker</h2><p>${esc(PEOPLE.npc2.name)} lives here and has no work. Whoever sees a job post takes it and works for you. In between they do the task that you give them. At most ${WORKERS.most} work for you.</p>${table(['', 'Does'], [...WORKDAY.flatMap((o, i) => [[`At ${o.when.at}:00`, esc((FLOWS[o.does] as Flow).does)], ...i < 2 ? [['Then', 'The task: any job that lasts']] : []])])}
<h2>Questions at your stand</h2><p>The stand is open only while you stand there. Then people ask, and you choose one of three answers, or the routine says the best one at once. Nobody waits longer than ${TIME.waits / HOUR} hours.</p>${table(['', 'Wants', 'Asks', 'What convinces them'], (Object.entries(TRADES)).flatMap(([trade, n]) => WISHES.filter((w, k) => !k || n.asks?.[w.what] || trade === 'grower').flatMap((w, k) => (n.asks?.[w.what] ?? w.asks).map((q, i) => [i ? '' : k && !n.asks?.[w.what] ? 'Everybody' : tradeName(trade), i ? '' : pill(things(w.what)[0]), esc(q.asks), esc(q.answers[0])]))), true)}
<h3>Buying and selling</h3><p>Everything else with a price can be bought from whoever makes it. Nobody brings cash from outside: it goes from hand to hand. One hour is ${HOUR / TICKS} seconds.</p>`
