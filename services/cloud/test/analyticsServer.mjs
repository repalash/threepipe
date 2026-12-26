// A stand-in for Analytics Engine's SQL API, which `teeny dev` doesn't have, for scripts/e2e.sh: it answers the queries of
// rollCatalogStats (src/catalogEvents.ts) from a file, {"<day>": {"events": [...], "links": [...]}}, read on each request.
//   node test/analyticsServer.mjs <port> <file> <token>
import fs from 'node:fs'
import http from 'node:http'

const [port, file, token] = process.argv.slice(2)
http.createServer(async(req, res) => {
    let sql = ''
    for await (const part of req) sql += part
    if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(403).end('wrong token')
    const days = JSON.parse(fs.readFileSync(file, 'utf8')), part = /FROM threepipe_asset_events /.test(sql) ? 'events' : 'links'
    const [from, to] = [...sql.matchAll(/toDateTime\('(\S+) 00:00:00'\)/g)].map(m => m[1])
    const inRange = Object.keys(days).filter(d => d >= from && d < to && days[d][part]?.length)
    // what the queries leave out: a hit with no caller (from before it was recorded)
    if (part === 'links' && / AND blob10 IN /.test(sql)) for (const d of Object.values(days)) d.links = d.links?.filter(l => l.caller)
    const rows = / AS day, /.test(sql) ? inRange.map(day => ({day, n: String(days[day][part].length)})) : inRange.flatMap(d => days[d][part])
    const [, limit, offset] = /LIMIT (\d+) OFFSET (\d+) FORMAT JSON$/.exec(sql)
    res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({data: rows.slice(+offset, +offset + +limit)}))
}).listen(Number(port), '127.0.0.1')
