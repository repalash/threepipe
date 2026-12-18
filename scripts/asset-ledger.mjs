// The asset factory's run ledger: one line per build of a model or a set (who and what made it, with which skill and
// method, how long it took, what it cost, how its checks came out), so methods, skills and models can be compared
// with numbers. It lives on threepipe cloud as JSON Lines; `record` appends with If-Match, so two writers never lose
// a line, and `report` writes a Markdown summary.
//
//   npm run assets:ledger -- record --assets pallet,traffic-cone --set props --method generator --outcome success \
//       [--run tmp/props-set/pallet ...] [--skill procedural-models] [--model <model id>] [--session <id>] \
//       [--minutes 35] [--tool-calls 120] [--tokens-in 4000000] [--tokens-out 90000] [--score 58.1] --note "…"
//   npm run assets:ledger -- report [--push]       summary by method, skill and set (--push uploads ledger.md)
//   npm run assets:ledger -- list [--last 20]       the latest lines as JSON
//   Options: --by <name> (default $USER), --dry-run (record: print the line, write nothing); for a run recorded later:
//   --date <YYYY-MM-DD> (when it ran), --skill-version <hash or 'none'> (the skill as it was then)
//   TP_LEDGER_REMOTE=p/<other> works on another copy; TP_CLOUD_API and TP_FILES_URL another cloud (see asset-inventory.mjs)
//
// Outcome (as Vercel's factory grades its runs): success (passed every check and was approved), flawed (shipped or
// kept with known problems), blocked (could not finish: a tool, a source or a decision missing), manual (a person
// had to do part of it). --run reads a run.mjs output folder (demos/props-set/run.mjs): the checks that passed and
// failed, triangles and CLI seconds per LOD. The skill's version is the git blob hash of its SKILL.md at HEAD.
// Agent numbers (minutes, tool calls, tokens) come from the session (get_session / list_events usage), when known.
//
// Live: https://files.threepipe.org/p/asset-factory/ledger.jsonl and …/ledger.md

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'

const REMOTE = process.env.TP_LEDGER_REMOTE || 'p/asset-factory'
const FILES = (process.env.TP_FILES_URL || 'https://files.threepipe.org').replace(/\/+$/, '')
const ENV_FILE = path.join(os.homedir(), '.config/threepipe-cloud/.env')
const OUTCOMES = ['success', 'flawed', 'blocked', 'manual']
const METHODS = ['generator', 'graph', 'kit', 'layout', 'simulation', 'shader', 'one-off', 'rigged', 'source']
const NUMBERS = ['minutes', 'tool-calls', 'tokens-in', 'tokens-out', 'score']

const args = process.argv.slice(2)
const VALUED = ['--assets', '--set', '--method', '--outcome', '--run', '--skill', '--model', '--session', '--note', '--by', '--last', '--date', '--skill-version', ...NUMBERS.map(n => `--${n}`)]
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined
const options = name => args.flatMap((a, i) => a === name ? [args[i + 1]] : [])
const flag = name => args.includes(name)
const command = args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]))

const commands = {record, report, list}
if (!commands[command]) usage(command ? `unknown command ${command}` : '')
await commands[command]()

async function record() {
    const assets = (option('--assets') || '').split(',').map(s => s.trim()).filter(Boolean)
    if (!assets.length) usage('give --assets <inventory ids, comma-separated>')
    const outcome = option('--outcome')
    if (!OUTCOMES.includes(outcome)) usage(`--outcome must be one of ${OUTCOMES.join(', ')}`)
    const method = option('--method')
    if (method && !METHODS.includes(method)) usage(`--method must be one of ${METHODS.join(', ')}`)
    const when = option('--date') ? new Date(option('--date')) : new Date()
    if (Number.isNaN(when.getTime())) usage('--date must be a date (YYYY-MM-DD)')
    const line = {
        id: `${when.toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`,
        date: when.toISOString(),
        ...(option('--date') ? {recorded: new Date().toISOString()} : {}),
        by: option('--by') || process.env.USER || 'unknown',
        assets, set: option('--set'), method, outcome,
        skill: option('--skill-version') === 'none' ? undefined
            : option('--skill-version') ? {name: option('--skill') || 'procedural-models', version: option('--skill-version')}
                : skillVersion(option('--skill') || 'procedural-models'),
        commit: git(['rev-parse', '--short', 'HEAD']),
        model: option('--model'), session: option('--session'),
    }
    for (const n of NUMBERS) {
        const v = option(`--${n}`)
        if (v === undefined) continue
        if (!Number.isFinite(Number(v)) || Number(v) < 0) usage(`--${n} must be a number`)
        line[n.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = Number(v)
    }
    const runs = options('--run').map(readRun)
    if (runs.length) {
        line.checks = {pass: sum(runs, r => r.pass), fail: sum(runs, r => r.fail)}
        line.runs = runs.map(r => ({model: r.model, allPass: r.allPass, pass: r.pass, fail: r.fail, lods: r.lods}))
    }
    if (option('--note')) line.note = option('--note')
    for (const k of Object.keys(line)) if (line[k] === undefined) delete line[k]
    if (flag('--dry-run')) return console.log(JSON.stringify(line, null, 1))

    const key = readKey()
    for (let attempt = 0; attempt < 5; attempt++) {
        const {text, etag} = await fetchLive()
        const body = (text ?? '') + JSON.stringify(line) + '\n'
        const res = await put(key, 'ledger.jsonl', body, 'application/x-ndjson', text === undefined ? {'if-none-match': '*'} : etag ? {'if-match': etag} : {})
        if (res.ok) return console.log(`recorded ${line.id}: ${assets.join(', ')} (${outcome}) → ${FILES}/${REMOTE}/ledger.jsonl`)
        await new Promise(r => setTimeout(r, 500 * (attempt + 1))) // 412: someone appended in between; read again
    }
    throw new Error('ledger.jsonl kept changing under us (5 tries): try again')
}

async function list() {
    const lines = parseLines((await fetchLive()).text)
    console.log(JSON.stringify(lines.slice(-Number(option('--last') || 20)), null, 1))
}

async function report() {
    const lines = parseLines((await fetchLive()).text)
    const md = render(lines)
    if (!flag('--push')) return console.log(md)
    const res = await put(readKey(), 'ledger.md', md, 'text/markdown; charset=utf-8')
    if (!res.ok) throw new Error(`PUT ledger.md: HTTP ${res.status}`)
    console.log(`${FILES}/${REMOTE}/ledger.md`)
}

/** A Markdown summary: totals, then per method, per skill version and per set */
function render(lines) {
    const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined }
    const fmt = (v, d = 0) => v === undefined ? '' : Number(v).toFixed(d)
    const groupBy = (f) => { const m = new Map(); for (const l of lines) { const k = f(l) ?? '(none)'; m.set(k, [...(m.get(k) || []), l]) } return m }
    const table = (title, by) => [`\n## By ${title}\n`,
        `| ${title} | Runs | Assets | Success | Flawed | Blocked | Manual | Checks passed | Median minutes / asset | Median output tokens / asset |`,
        '|---|---|---|---|---|---|---|---|---|---|',
        ...[...groupBy(by)].map(([k, ls]) => {
            const n = o => ls.filter(l => l.outcome === o).length
            const pass = sum(ls, l => l.checks?.pass ?? 0), all = pass + sum(ls, l => l.checks?.fail ?? 0)
            return `| ${k} | ${ls.length} | ${sum(ls, l => l.assets.length)} | ${n('success')} | ${n('flawed')} | ${n('blocked')} | ${n('manual')} | ${all ? `${pass}/${all}` : ''} | ${fmt(median(ls.map(l => l.minutes / l.assets.length)), 1)} | ${fmt(median(ls.map(l => l.tokensOut / l.assets.length)))} |`
        })].join('\n')
    return [`# Asset factory ledger\n`,
        `> ${lines.length} runs, ${sum(lines, l => l.assets.length)} assets, as of ${new Date().toISOString().slice(0, 10)}. Source: [ledger.jsonl](${FILES}/${REMOTE}/ledger.jsonl); record with \`npm run assets:ledger\` (scripts/asset-ledger.mjs in threepipe).\n`,
        table('method', l => l.method), table('skill', l => l.skill ? `${l.skill.name}@${l.skill.version}` : undefined), table('set', l => l.set),
        `\n## Latest runs\n`, '| Date | Assets | Method | Outcome | Minutes | Tool calls | Output tokens | Checks | Note |', '|---|---|---|---|---|---|---|---|---|',
        ...lines.slice(-30).reverse().map(l => `| ${l.date.slice(0, 10)} | ${l.assets.join(', ')} | ${l.method ?? ''} | ${l.outcome} | ${fmt(l.minutes)} | ${fmt(l.toolCalls)} | ${fmt(l.tokensOut)} | ${l.checks ? `${l.checks.pass}/${l.checks.pass + l.checks.fail}` : ''} | ${(l.note ?? '').replace(/\|/g, '\\|')} |`),
        ''].join('\n')
}

/** Reads a run.mjs output folder: check-report.md's PASS/FAIL rows, and per LOD its triangles and CLI seconds */
function readRun(dir) {
    const file = path.join(dir, 'check-report.md')
    if (!fs.existsSync(file)) usage(`--run ${dir}: no check-report.md (run demos/props-set/run.mjs first)`)
    const text = fs.readFileSync(file, 'utf8')
    const lods = [...text.matchAll(/^## LOD (\d+)\s*\n+(\d+) objects, (\d+) triangles, CLI ([\d.]+) s/gm)]
        .map(m => ({lod: Number(m[1]), objects: Number(m[2]), triangles: Number(m[3]), seconds: Number(m[4])}))
    return {model: path.basename(path.resolve(dir)), pass: (text.match(/\| PASS \|/g) || []).length,
        fail: (text.match(/\| \*\*FAIL\*\* \|/g) || []).length, allPass: text.includes('**ALL PASS**'), lods}
}

function skillVersion(name) {
    const file = `.claude/skills/${name}/SKILL.md`
    const version = git(['rev-parse', `HEAD:${file}`])
    return {name, version: version ? version.slice(0, 8) : 'not-in-git'}
}

function git(a) {
    try { return execFileSync('git', a, {stdio: ['ignore', 'pipe', 'ignore']}).toString().trim() } catch { return undefined }
}

function parseLines(text) {
    return (text ?? '').split('\n').filter(Boolean).map((l, i) => {
        try { return JSON.parse(l) } catch { throw new Error(`ledger.jsonl line ${i + 1} is not JSON`) }
    })
}

function sum(xs, f) { return xs.reduce((s, x) => s + (Number(f(x)) || 0), 0) }

/** The live ledger text (undefined when there is none) and its ETag, past the one-minute caches */
async function fetchLive() {
    const res = await fetch(`${FILES}/${REMOTE}/ledger.jsonl?fresh=${Date.now()}${crypto.randomBytes(4).toString('hex')}`, {headers: {'cache-control': 'no-cache'}})
    const gone = res.status === 404 || res.status === 410
    if (!gone && !res.ok) throw new Error(`GET ledger.jsonl: HTTP ${res.status}`)
    return {text: gone ? undefined : await res.text(), etag: res.headers.get('etag') ?? undefined}
}

/** PUT one file under REMOTE; a 412 is returned for the caller to retry, other errors throw */
async function put(key, name, body, type, headers = {}) {
    const api = (process.env.TP_CLOUD_API || readEnv().TP_CLOUD_API || 'https://cloud.threepipe.org').replace(/\/+$/, '')
    const url = `${api}/api/v1/uploads/${REMOTE}/${name}`
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, {method: 'PUT', headers: {authorization: `Bearer ${key}`, 'content-type': type, ...headers}, body}).catch(e => ({ok: false, status: 0, text: async() => String(e)}))
        if (res.ok || res.status === 412) return res
        if ((res.status === 0 || res.status >= 500) && attempt < 2) continue
        throw new Error(`PUT ${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    }
}

function readKey() {
    const key = process.env.TP_CLOUD_KEY || readEnv().TP_CLOUD_KEY
    if (!key) usage(`no TP_CLOUD_KEY in the environment or ${ENV_FILE}`)
    return key
}

function readEnv() {
    const out = {}
    if (fs.existsSync(ENV_FILE)) {
        for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
            const m = line.match(/^\s*(TP_CLOUD_\w+)\s*=\s*(.*?)\s*$/)
            if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
        }
    }
    return out
}

function usage(message) {
    if (message) console.error(message)
    console.error('usage: npm run assets:ledger -- record --assets <ids> --outcome <success|flawed|blocked|manual> [options] | report [--push] | list [--last n]')
    process.exit(1)
}
