import {writeFileSync} from 'node:fs'
import {ROCKET_PARTS, ROCKET_PRESETS} from '/home/user/tpme/plugins/modelling-parts/src/kits/rocket/index'
import {assemble, assemblyCommands} from '/home/user/tpme/plugins/modelling-parts/src/kits/connect'
const [out, glb] = process.argv.slice(2)
const PARTS = new Map(ROCKET_PARTS.map(p => [p.id, p]))
const CASES: [string, string, Record<string, unknown>][] = [
  ['tank', 'kit/rocket/tank', {size: '1.6m', length: 4, radial: 4, radialPhase: 45}],
  ['tank-adapter', 'kit/rocket/tank', {size: '3.2m', topSize: '2.4m', length: 4.5}],
  ['engine', 'kit/rocket/engine', {size: '1.6m', expansion: 16}],
  ['engine-vacuum', 'kit/rocket/engine', {size: '2.4m', expansion: 40}],
  ['engine-cone-mount', 'kit/rocket/engine', {size: '3.2m', expansion: 12, mount: 'cone'}],
  ['booster', 'kit/rocket/booster', {diameter: 1.4, length: 20, attachAt: 0.3}],
  ['decoupler', 'kit/rocket/decoupler', {size: '1.6m'}],
  ['nose-von-karman', 'kit/rocket/nose-cone', {size: '1.6m', shape: 'von-karman', fineness: 2.5}],
  ['nose-ogive', 'kit/rocket/nose-cone', {size: '1.6m', shape: 'ogive', fineness: 2}],
  ['fin', 'kit/rocket/fin', {rootChord: 1.3, tipChord: 0.5, span: 0.65, thickness: 0.05}],
  ['leg-deployed', 'kit/rocket/landing-leg', {length: 2.5}],
  ['leg-folded', 'kit/rocket/landing-leg', {length: 2.5, deployed: false}],
  ['capsule', 'kit/rocket/capsule', {size: '2.4m'}],
  ['interstage', 'kit/rocket/interstage', {size: '2.4m'}],
  ['fairing-hammerhead', 'kit/rocket/fairing', {size: '2.4m', bodySize: '3.2m', length: 4, fineness: 1.4}],
  ['fairing', 'kit/rocket/fairing', {size: '1.6m', shape: 'lv-haack'}],
]
const sets: {name: string, type: string, cmds: unknown[]}[] = []
for (const [name, type, params] of CASES) sets.push({name, type, cmds: [{op: 'part', type, name, params}]})
for (const [name, pl] of Object.entries(ROCKET_PRESETS)) {
  const r = assemble(pl, PARTS)
  if (r.errors.length) throw new Error(name + ': ' + r.errors.join('; '))
  sets.push({name: 'preset-' + name, type: 'preset', cmds: assemblyCommands(r, {prefix: name + '-'})})
}
for (const s of sets) writeFileSync(`${out}/${s.name}.json`, JSON.stringify([...s.cmds, {op: 'export', path: `${glb}/${s.name}.glb`, viewerConfig: false}]))
writeFileSync(`${out}/../cases.json`, JSON.stringify(sets.map(s => ({name: s.name, type: s.type}))))
console.log(sets.length, 'sets')
