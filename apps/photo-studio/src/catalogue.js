import * as T from 'threepipe'
import {ASSETS} from './assets.js'

// Poses use degrees, camera distances scale with the sample. Source files and
// licensing are recorded next to the models. Each finish stays editable.
export const subjects = [
    {
        id: 'car',
        title: 'Apex GT',
        kit: 'apex',
        credit: 'E. Chadwick · DGG / Studio',
        angle: 53,
        elevation: 6,
        lens: 72,
        dist: 1.66,
        zoom: 1.056,
        x: -0.014,
        y: -0.038,
        aspect: '16:9',
        preset: 26,
        shots: [
            ['Front wheel', 60, 5, 2.35, -0.127, -0.052],
            ['Profile', 90, 4, 1.02],
            ['Tail', -138, 11, 1.02],
        ],
    },
    {
        id: 'watch',
        file: 'meridian',
        title: 'Meridian 03',
        credit: 'Photo Studio',
        angle: 24,
        elevation: 16,
        lens: 100,
        zoom: 1.047,
        x: -0.114,
        y: -0.005,
        aspect: '4:5',
        preset: 30,
        shots: [
            ['Dial', -4, 4, 1.86, 0.004, -0.032],
            ['Crown', 58, 9, 1.93, -0.208, -0.046],
            ['Movement', 138, 11, 1.42, -0.16, 0.06],
        ],
    },
    {
        id: 'shoe',
        title: 'Relay runner',
        kit: 'relay',
        credit: 'Shopify / Studio',
        angle: -32,
        elevation: 15,
        lens: 80,
        zoom: 1.65,
        x: -0.031,
        y: -0.031,
        aspect: '3:2',
        preset: 34,
        shots: [
            ['Upper', -35, 48, 3.05, 0.01, 0.063],
            ['Side', 0, 6, 1.48],
            ['Heel', 139, 15, 1.53],
        ],
    },
    {
        id: 'portrait',
        file: 'portrait-hd',
        title: 'Portrait study',
        credit: 'Lee Perry-Smith · Infinite',
        angle: 21,
        elevation: 2,
        lens: 100,
        zoom: 1.08,
        aspect: '4:5',
        preset: 37,
        scale: 0.05,
        stage: 'Studio',
        y: 0.055,
        shots: [
            ['Eyes', -12, 3, 2.28, 0, 0.133],
            ['Profile', 88, 2, 1.15],
            ['Three-quarter', -42, 6, 1.19],
        ],
    },
    {
        id: 'digital',
        file: 'watch',
        title: 'Chronograph',
        credit: 'Eric Chadwick · DGG',
        angle: 27,
        elevation: 16,
        lens: 100,
        zoom: 0.82,
        x: -0.073,
        finish: 1,
        aspect: '4:5',
        preset: 17,
        scale: 0.011,
        shots: [
            ['Dial', -5, 6, 1.8, -0.055, 0.05],
            ['Crown', 63, 12, 1.2],
            ['Clasp', -145, 22, 1.03],
        ],
    },
]
export async function stageSample(scene, model, variants) {
    if (!model?.credit) return
    if (model.scale) scene.scale.multiplyScalar(model.scale)
    scene.traverse(m => {
        if (m.isLight || m.isCamera) m.visible = false
    })
    if (model.kit) {
        const extras = await new T.GLTFLoader().loadAsync(ASSETS + 'subjects/' + model.kit + '.glb')
        if (model.id === 'car') {
            for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
                const wheel = scene.getObjectByName(name)
                wheel?.removeFromParent()
            }
            // A tight clear coat over a broader, less noisy metallic base.
            const tuned = new Set()
            scene.traverse(o => {
                if (!o.isMesh) return
                for (const m of [o.material, ...Object.values(o.userData._variantMaterials || {}).map(it => it.material)]) {
                    if (tuned.has(m)) continue
                    tuned.add(m)
                    if (/^Paint [12]/.test(m.name)) {
                        const body = m.name.startsWith('Paint 1')
                        m.normalScale?.multiplyScalar(0.22)
                        m.clearcoat = body ? 1 : 0.52
                        m.clearcoatRoughness = body ? 0.092 : 0.205
                        if (body) {
                            m.metalness = 0.78
                            m.roughness = 0.32
                        }
                    }
                    if (m.name === 'Headlight') m.emissiveIntensity = 0.6
                    if (m.name === 'Glass') {
                        o.userData.clearCover = true
                        m.ior = 1.49
                        m.color.set(0xe0e8ef)
                        m.roughness = 0.048
                    }
                }
            })
            const paint = {'Racing green': 0x105443, 'Glacier blue': 0x829eb9, 'Solar orange': 0xf25417, 'Storm grey': 0x505967}
            const colorways = new Map()
            scene.traverse(o => {
                const table = o.userData._variantMaterials
                if (!o.isMesh || !table) return
                const base = table[variants[0]].material
                for (const [label, color] of Object.entries(paint)) {
                    let material = base
                    if (base.name.startsWith('Paint 1')) {
                        if (!colorways.has(label)) {
                            material = base.clone()
                            material.color.set(color)
                            material.name = 'Paint 1 ' + label
                            colorways.set(label, material)
                        }
                        material = colorways.get(label)
                    }
                    table[label] = {material}
                }
            })
            variants.push(...Object.keys(paint))
        } else {
            const cloth = new Map()
            scene.traverse(o => {
                if (!o.isMesh) return
                for (const entry of Object.values(o.userData._variantMaterials || {})) {
                    const m = entry.material
                    if (!cloth.has(m)) {
                        const textile = new T.MeshPhysicalMaterial()
                        T.MeshStandardMaterial.prototype.copy.call(textile, m)
                        textile.sheen = 0.33
                        textile.sheenRoughness = 0.84
                        textile.sheenColor.set(0xb3c6d3)
                        textile.normalScale.multiplyScalar(1.18)
                        if (entry === o.userData._variantMaterials.midnight) textile.color.set(0xced8d6)
                        if (textile.map) textile.map.anisotropy = 8
                        cloth.set(m, textile)
                    }
                    entry.material = cloth.get(m)
                }
            })
        }
        scene.add(extras.scene)
        return
    }
    if (model.id === 'watch') {
        const finishes = {
            'Lagoon & rose': [0x164546, 0xf3b584, 0xe5e0ce, 0xb6c0ca, 0xff592a],
            Panda: [0xede9db, 0xd2d6db, 0x2a303b, 0xadb4c0, 0xe84321],
            Midnight: [0x121933, 0xede3ce, 0x334665, 0x686e78, 0xff9843],
            Champagne: [0x9f6c42, 0xffce89, 0xf3e9ce, 0xe9b977, 0x8a1e08],
            Carbon: [0x222227, 0x8a929d, 0x35343a, 0x36373e, 0xff490b],
        }
        variants.push(...Object.keys(finishes))
        scene.traverse(o => {
            if (!o.isMesh) return
            const m = o.material
            if (m.name === 'Sapphire') {
                m.depthWrite = false
                o.userData.clearCover = true
            }
            const i = ['Enamel', 'Blush gold', 'Opaline', 'Brushed steel', 'Vermilion'].indexOf(m.name)
            if (i < 0 && !['Dial print', 'Heat blued steel'].includes(m.name)) return
            o.userData._variantMaterials = {}
            for (const [label, colors] of Object.entries(finishes)) {
                const material = m.clone()
                if (i >= 0) material.color.set(colors[i])
                if (m.name === 'Dial print' && label === 'Panda') material.color.set(0xa38a62)
                if (m.name === 'Heat blued steel' && [0x2a303b, 0x334665, 0x35343a].includes(colors[2])) material.color.set(0xf0d1a2)
                o.userData._variantMaterials[label] = {material}
            }
        })
        return
    }
    if (model.id !== 'portrait') return
    const load = new T.TextureLoader()
    const [map, normalMap, specularIntensityMap] = await Promise.all(
        ['Map-COL.jpg', 'Infinite-Level_02_Tangent_SmoothUV.jpg', 'Map-SPEC.jpg'].map(f => load.loadAsync(ASSETS + 'subjects/' + f))
    )
    map.colorSpace = T.SRGBColorSpace
    for (const t of [map, normalMap, specularIntensityMap]) {
        t.anisotropy = 4
        t.flipY = true
    }
    const common = {normalMap, normalScale: new T.Vector2(0.65, 0.65)}
    const skin = new T.MeshPhysicalMaterial({
        ...common,
        map,
        roughness: 0.49,
        specularIntensityMap,
        specularIntensity: 0.43,
        sheen: 0.14,
        sheenColor: 0xe9a07a,
        sheenRoughness: 0.77,
    })
    const materials = {
        Scan: skin,
        'Ivory plaster': new T.MeshStandardMaterial({...common, color: 0xe7dfce, roughness: 0.74}),
        'Cast bronze': new T.MeshStandardMaterial({...common, color: 0xab6733, metalness: 0.89, roughness: 0.27}),
        Obsidian: new T.MeshPhysicalMaterial({...common, color: 0x1b1a1f, roughness: 0.34, clearcoat: 0.68, clearcoatRoughness: 0.15}),
    }
    variants.push(...Object.keys(materials))
    scene.traverse(m => {
        if (!m.isMesh) return
        m.material = skin
        m.userData._variantMaterials = Object.fromEntries(Object.entries(materials).map(([n, material]) => [n, {material}]))
    })
}
