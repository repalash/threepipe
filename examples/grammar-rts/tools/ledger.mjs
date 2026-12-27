// The board's ledger (board/ledger.json): how many passes each piece has gone through, and how often agents looked at it.
//   node examples/grammar-rts/tools/ledger.mjs passes            counts the commits of every source file again (git)
//   node examples/grammar-rts/tools/ledger.mjs seen <id> …       an agent looked at these pieces in a picture, close enough to
//                                                                judge them: a piece (`homestead/hearth`), a kind (`homestead`)
//   node examples/grammar-rts/tools/ledger.mjs list              the pieces, the least worked on and looked at first
// Palash's own looks are counted by the page (his link's key, the saves service): VIEWS_KEY=<key> adds them to `list`.
import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'

const file = new URL('../board/ledger.json', import.meta.url), root = new URL('../../../', import.meta.url).pathname
const ledger = JSON.parse(readFileSync(file, 'utf8'))
const [what, ...args] = process.argv.slice(2)
const save = () => writeFileSync(file, JSON.stringify(ledger, null, 1) + '\n')
if (what === 'passes') {
    for (const k of Object.values(ledger.kinds)) {
        k.passes = k.src.length ? execFileSync('git', ['-c', 'safe.directory=*', '-C', root, 'log', '--no-merges', '--format=%h', '--', ...k.src], {encoding: 'utf8'}).split('\n').filter(Boolean).length : 0
    }
    save()
} else if (what === 'seen') {
    for (const id of args) {
        const ids = id.includes('/') ? [id] : ledger.kinds[id]?.pieces.map(p => id + '/' + p)
        if (!ids) throw new Error(`no kind ${id} (one of ${Object.keys(ledger.kinds).join(', ')})`)
        for (const i of ids) {
            const [kind, piece] = i.split('/')
            if (!ledger.kinds[kind]?.pieces.includes(piece)) throw new Error(`no piece ${i}`)
            ledger.agents[i] = (ledger.agents[i] ?? 0) + 1
        }
    }
    save()
} else if (what === 'list') {
    let mine = {}
    if (process.env.VIEWS_KEY) {
        const r = await fetch('https://gablecrown.app.teenyapp.com/saves/get', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: process.env.VIEWS_KEY, slot: 'board-views'})})
        if (r.ok) mine = JSON.parse((await r.json()).save.data)
        else if (r.status !== 404) throw new Error('the views: ' + r.status)
    }
    const rows = Object.entries(ledger.kinds).flatMap(([k, v]) => v.pieces.map(p => ({piece: `${k}/${p}`, passes: v.passes + (v.outside ?? 0), agents: ledger.agents[`${k}/${p}`] ?? 0, palash: mine[`${k}/${p}`] ?? 0})))
    console.table(rows.sort((a, b) => a.passes + a.agents + a.palash * 3 - (b.passes + b.agents + b.palash * 3)))
} else throw new Error('passes, seen <id> … or list')
