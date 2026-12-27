// The board's ledger (board/ledger.json): how many passes each piece has gone through, and how often agents looked at it.
//   node examples/grammar-rts/tools/ledger.mjs passes            counts the commits of every source file again (git)
//   node examples/grammar-rts/tools/ledger.mjs seen <id> …       an agent looked at these pieces in a picture, close enough to
//                                                                judge them: a piece (`homestead/hearth`), a kind (`homestead`)
//   node examples/grammar-rts/tools/ledger.mjs notes [dir]        Palash's notes from the review page, what he calls finished, his files (saved to dir)
//   node examples/grammar-rts/tools/ledger.mjs list              the pieces, the least worked on and looked at first
// Palash's own looks are counted by the page (his link's key, the saves service): VIEWS_KEY=<key> adds them to `list`; `notes` needs it.
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'

const file = new URL('../board/ledger.json', import.meta.url), root = new URL('../../../', import.meta.url).pathname
const ledger = JSON.parse(readFileSync(file, 'utf8'))
const [what, ...args] = process.argv.slice(2)
const slot = async name => {
    const r = await fetch('https://gablecrown.app.teenyapp.com/saves/get', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({key: process.env.VIEWS_KEY, slot: name})})
    if (r.status === 404) return null
    if (!r.ok) throw new Error(name + ': ' + r.status)
    return (await r.json()).save.data
}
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
    if (process.env.VIEWS_KEY) mine = JSON.parse(await slot('board-views') ?? '{}')
    const rows = Object.entries(ledger.kinds).flatMap(([k, v]) => v.pieces.map(p => ({piece: `${k}/${p}`, passes: v.passes + (v.outside ?? 0), agents: ledger.agents[`${k}/${p}`] ?? 0, palash: mine[`${k}/${p}`] ?? 0})))
    console.table(rows.sort((a, b) => a.passes + a.agents + a.palash * 3 - (b.passes + b.agents + b.palash * 3)))
} else if (what === 'notes') {
    for (const [id, n] of Object.entries(JSON.parse(await slot('board-notes') ?? '{}'))) {
        if (!n.text && !n.finished && !n.stage && !n.files?.length) continue
        console.log(`${id}${n.finished ? '  [finished]' : ''}${n.stage ? `  [${n.stage}]` : ''}  ${n.at}\n  ${n.text ?? ''}`)
        for (const f of n.files ?? []) {
            console.log(`  file ${f.name} (${f.size} bytes)`)
            if (!args[0]) continue
            mkdirSync(args[0], {recursive: true})
            const parts = []
            for (let i = 0; i < f.parts; i++) parts.push(Buffer.from(await slot(`bf-${f.id}-${i}`), 'base64'))
            writeFileSync(`${args[0]}/${f.id}-${f.name.replace(/[^\w.-]/g, '_')}`, Buffer.concat(parts))
        }
    }
} else throw new Error('passes, seen <id> …, notes or list')
