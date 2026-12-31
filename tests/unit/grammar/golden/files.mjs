// The binary files of the golden tests (compressed outputs of the Rust engine, sample meshes, Kenney's pieces). They are not in git
// (AGENTS.md): each is fetched once from threepipe cloud, checked, and kept under node_modules/.cache. To change one, upload the
// whole folder anew (`npm run cloud:upload -- <folder> a/ --folder`), then set FOLDER and the hashes (sha256) here.
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'

const FOLDER = '9a44c42db1890240', CLOUD = `https://files.threepipe.org/a/${FOLDER}/`
const FILES = {
    'derive-golden.json.gz': 'f3ed6dd4e65f004d5a58d982705e821b6527c38eedb7f281f6727c34d46d693b',
    'kenney-modular-buildings/Textures/colormap.png': '66fd49be148f32e88f6c8cace67120250d1943a7856601158ad0ff24651db0b0',
    'kenney-modular-buildings/door-brown.glb': '05d107b6443dd210c451ae176db2fb2cc0f1c1729259aea7fbd26e89b6d769e0',
    'kenney-modular-buildings/door-white-glass.glb': 'e7f21a2a54519714f7149b0616fbc1534d09e5bb24bc740b4f5f3cdff6d36e2b',
    'kenney-modular-buildings/window-white.glb': '2bb5161351c1660fc619af68d2ef5db9b2c4296a991ba1d2ef882cd3bda08a62',
    'libm-glibc.json.gz': '79610d1c81e674689f7a44389a9530a976a6c48a22d107704d16ed5179989eac',
    'mesh-golden.json.gz': '5bf677c53af98e7e3ddc445fe984268f6bea565796fd598e667a872a68a001a2',
    'mikk-obj/cube.obj.gz': '3b891085e7c2dfef81a914393e486b0760789c2870510c48361973475d481b70',
    'mikk-obj/doomcone.obj.gz': '2f2fb7997bf4f9a07df33fe9111046aacd4f4e679534cee3e1d1a9cfbcccf2c0',
    'mikk-obj/doomcone_smooth.obj.gz': 'b10898837f63ee8838c0fc84788bf5723c15ae3c01388bf3906993a718f708ae',
    'mikk-obj/obliterated.obj.gz': 'bfe1eafa350dd4890ebe61426bf6b64a7fe7db23f55d106e0e6493edd5db0938',
    'mikk-obj/rancid_geometry.obj.gz': 'fe32464b7c9b76ef6c7416e69f203edbccd6109279010fe1b4831e9cc8322d11',
    'spawn-derive-golden.json.gz': 'bbe60cbddeb40b0845188418b5c27042050441b91c2063afc5412dc38bfeac3f',
    'spawn-golden.json.gz': '2c2443eca0f2b2b848ff94c030a304ff5a23d3ac27e9de1df1e7b563d53504a5',
}
/** Where they are, once this module is loaded */
export const remote = join(import.meta.dirname, '../../../../node_modules/.cache/threepipe-tests', FOLDER)
/** The names of those in a folder */
export const remoteFiles = folder => Object.keys(FILES).filter(n => n.startsWith(folder + '/')).map(n => n.slice(folder.length + 1))

const sha = data => createHash('sha256').update(data).digest('hex')
await Promise.all(Object.entries(FILES).map(async([name, hash]) => {
    const to = join(remote, name)
    if (existsSync(to) && sha(readFileSync(to)) === hash) return
    const response = await fetch(CLOUD + name)
    if (!response.ok) throw new Error(`${CLOUD + name}: ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    if (sha(data) !== hash) throw new Error(`${CLOUD + name} is not the file the tests expect`)
    mkdirSync(dirname(to), {recursive: true})
    // (test files run side by side: each writes its own, and the last one stays)
    const part = `${to}.${process.pid}.${Math.random().toString(36).slice(2)}`
    writeFileSync(part, data)
    renameSync(part, to)
}))
