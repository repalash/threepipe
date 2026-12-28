// What is in the game when it is played by itself (items/index.html?play=1): the items that are out of scratch on the board now.
//   node examples/grammar-rts/tools/play-list.mjs
import {readFileSync, writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const here = new URL('../items/', import.meta.url), key = readFileSync(join(homedir(), '.config/gablecrown-board.key'), 'utf8').trim()
const r = await fetch('https://gablecrown.app.teenyapp.com/saves/get', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key, slot: 'board-notes'})})
if (!r.ok) throw new Error('the board: ' + r.status)
const marks = JSON.parse((await r.json()).save.data), {items} = JSON.parse(readFileSync(new URL('items.json', here), 'utf8'))
const out = items.map(i => i.id).filter(id => (marks['item:' + id]?.stage ?? items.find(i => i.id === id).stage ?? 'scratch') !== 'scratch')
writeFileSync(new URL('play.json', here), JSON.stringify(out) + '\n')
console.log(out.length, 'of', items.length, 'items are in the game')
