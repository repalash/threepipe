// threepipe cloud's a/ folders (services/cloud/src/assetFolders.ts, cloud PR #327): a folder of files at a permanent,
// content-addressed path https://files.threepipe.org/a/<id>/<path>, sealed once declared, removed by staff only. The
// catalog's copies of others' files go there (never the samples bucket, which keeps open-source example samples and
// the old models); threepipe's own files go to p/. The id is known before the upload, so rows carry their final URLs.
// Used by build-catalog.mjs (the lists group), rocketbox/ and the upload (cloud-upload.mjs --folder checks the id the
// server answers against the folder's name).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const FILES = 'https://files.threepipe.org'
/**
 * The hex characters of the manifest's sha256 that name a folder (services/cloud/src/limits.ts ASSET_FOLDER_ID_HEX: 64
 * bits, so ids don't collide at any number of folders; an a/ file's short hash has 8)
 */
export const A_FOLDER_ID_HEX = 16

const utf8 = s => Buffer.from(s.normalize('NFC'), 'utf8')
export const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

/**
 * The id of an a/ folder of files [{path, sha256, size}]: the first A_FOLDER_ID_HEX hex of the sha256 of its manifest,
 * the lines `<path>\t<sha256>\t<size>\n` sorted by the UTF-8 bytes of the path, paths NFC (assetFolders.ts manifestOf).
 */
export function folderId(files) {
    const lines = files.map(f => ({path: f.path.normalize('NFC'), line: `${f.path.normalize('NFC')}\t${f.sha256.toLowerCase()}\t${f.size}\n`}))
        .sort((a, b) => Buffer.compare(utf8(a.path), utf8(b.path)))
    return crypto.createHash('sha256').update(lines.map(l => l.line).join('')).digest('hex').slice(0, A_FOLDER_ID_HEX)
}

/** The URL of a file in a folder: each path segment encoded */
export const folderUrl = (id, rel) => `${FILES}/a/${id}/${rel.split('/').map(encodeURIComponent).join('/')}`

/**
 * Stages files as one a/ folder in <out>/a/<id>/: `files` [{path, from}] (a file to copy) or [{path, bytes}] (made
 * here). → {id, dir, url(path)}. The same files make the same folder (and id) again.
 */
export function stageFolder(out, files) {
    const read = files.map(f => {
        const bytes = f.bytes ?? fs.readFileSync(f.from)
        return {path: f.path.normalize('NFC'), bytes, sha256: sha256(bytes), size: bytes.length}
    })
    const id = folderId(read)
    const dir = path.join(out, 'a', id)
    for (const f of read) {
        const dest = path.join(dir, f.path)
        if (!path.resolve(dest).startsWith(path.resolve(dir) + path.sep)) throw new Error(`${f.path} is outside the folder`)
        fs.mkdirSync(path.dirname(dest), {recursive: true})
        fs.writeFileSync(dest, f.bytes)
    }
    return {id, dir, url: rel => folderUrl(id, rel)}
}
