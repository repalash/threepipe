// Reads an exported GLB back in Node (gltf-transform) and the Khronos validator: what the file holds, and whether it is
// sound. Bounds are of what a viewer draws: each vertex through its node's world matrix, per GPU instance
// (EXT_mesh_gpu_instancing) and through its joints for a skinned mesh (joint world matrix x inverse bind matrix,
// weighted), in metres, Y up. A file with no triangles or with non-finite bounds is a failure.
import fs from 'node:fs'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import validator from 'gltf-validator'
import {Matrix4, Quaternion, Vector3} from 'three'
import {sceneTriangles} from '../../gltf-info.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

export async function verifyGLB(file) {
    const bytes = new Uint8Array(fs.readFileSync(file))
    const report = await validator.validateBytes(bytes, {maxIssues: 50})
    const doc = await io.readBinary(bytes)
    const root = doc.getRoot()
    const scene = root.getDefaultScene() ?? root.listScenes()[0]
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)
    const v = new Vector3(), w = new Vector3(), acc = new Vector3()
    const I = new Matrix4(), J = new Matrix4()
    let meshNodes = 0, instanced = 0, skinned = 0, nonFinite = 0
    const extend = p => {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) { nonFinite++; return }
        min.min(p); max.max(p)
    }
    scene.traverse(node => {
        const mesh = node.getMesh()
        if (!mesh) return
        meshNodes++
        const world = new Matrix4().fromArray(node.getWorldMatrix())
        // per-instance matrices (identity when not instanced)
        let instances = [new Matrix4()]
        const inst = node.getExtension('EXT_mesh_gpu_instancing')
        if (inst) {
            instanced++
            const t = inst.getAttribute('TRANSLATION'), r = inst.getAttribute('ROTATION'), s = inst.getAttribute('SCALE')
            const n = (t ?? r ?? s).getCount()
            instances = []
            for (let i = 0; i < n; i++) {
                const tt = t ? t.getElement(i, []) : [0, 0, 0], rr = r ? r.getElement(i, []) : [0, 0, 0, 1], ss = s ? s.getElement(i, []) : [1, 1, 1]
                instances.push(new Matrix4().compose(new Vector3(...tt), new Quaternion(...rr), new Vector3(...ss)))
            }
        }
        const skin = node.getSkin()
        let jointMats = null
        if (skin) {
            skinned++
            const ibm = skin.getInverseBindMatrices()
            jointMats = skin.listJoints().map((j, i) => new Matrix4().fromArray(j.getWorldMatrix()).multiply(ibm ? I.fromArray(ibm.getElement(i, [])) : I.identity()))
        }
        for (const prim of mesh.listPrimitives()) {
            const pos = prim.getAttribute('POSITION')
            if (!pos) continue
            const joints = prim.getAttribute('JOINTS_0'), weights = prim.getAttribute('WEIGHTS_0')
            const jj = [], ww = []
            for (let i = 0; i < pos.getCount(); i++) {
                v.fromArray(pos.getElement(i, []))
                if (jointMats && joints && weights) {
                    joints.getElement(i, jj); weights.getElement(i, ww)
                    acc.set(0, 0, 0)
                    for (let k = 0; k < 4; k++) if (ww[k]) acc.addScaledVector(w.copy(v).applyMatrix4(jointMats[jj[k]]), ww[k])
                    extend(acc)
                    continue
                }
                for (const im of instances) extend(w.copy(v).applyMatrix4(J.multiplyMatrices(world, im)))
            }
        }
    })
    const skins = root.listSkins().map(s => ({name: s.getName(), joints: s.listJoints().length}))
    const triangles = sceneTriangles(root)
    const finite = Number.isFinite(min.x) && nonFinite === 0
    const out = {
        triangles,
        meshes: meshNodes,
        primitives: root.listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0),
        materials: root.listMaterials().length,
        materialNames: root.listMaterials().map(m => m.getName()),
        nodes: root.listNodes().length,
        allNodeNames: root.listNodes().map(n => n.getName()),
        topNodes: scene.listChildren().flatMap(n => [n.getName(), ...n.listChildren().map(c => '  ' + c.getName())]).slice(0, 40),
        instancedNodes: instanced,
        skinnedNodes: skinned,
        skins,
        textures: root.listTextures().length,
        extensionsUsed: root.listExtensionsUsed().map(e => e.extensionName),
        bounds: finite ? {min: min.toArray().map(x => +x.toFixed(4)), max: max.toArray().map(x => +x.toFixed(4))} : null,
        size: finite ? max.clone().sub(min).toArray().map(x => +x.toFixed(3)) : null,
        nonFiniteVertices: nonFinite,
        validator: {errors: report.issues.numErrors, warnings: report.issues.numWarnings, infos: report.issues.numInfos,
            messages: report.issues.messages.filter(m => m.severity <= 1).slice(0, 8).map(m => `${m.severity ? 'warning' : 'error'} ${m.code}: ${m.message} (${m.pointer ?? ''})`)},
    }
    out.ok = triangles > 0 && finite && report.issues.numErrors === 0
    return out
}
