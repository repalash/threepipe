/**
 * Scene-level commands: `rename`, `material`, `select`, `light`, `lighting`, `display`.
 *
 * None of these touch topology. They exist because a modelling session is not only geometry - an
 * agent that cannot name a part cannot refer to it later, and one that cannot change a colour or a
 * light cannot tell from a screenshot whether the shape it just built is the shape it meant.
 */

import {
    AmbientLight2,
    Color,
    DirectionalLight2,
    IObject3D,
    PointLight2,
    safeSetProperty,
    SpotLight2,
    Vector3,
} from 'threepipe'
import {CommandContext, CommandDefinition, S, schema} from './types'
import {readTarget, readTargets, readVec3} from './params'
import {MATERIAL_PRESETS} from '../materials/presets'
import {reliefNormalTexture} from '../materials/surfaceTexture'
import {defaultSpec, libraryTextures, MaterialSpec} from '../materials/library'
import type {SurfacePattern} from '../materials/textures'
import {setShading} from './params'

export const renameCommand: CommandDefinition = {
    op: 'rename',
    summary: 'Give an object a new name.',
    description: 'Names are how every later command refers to an object, so naming parts as you '
        + 'build them is what keeps a long session addressable.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The object to rename.'),
        objects: S.objectRef('Alias for `object`.'),
        name: S.string('The new name. Must not already be taken.'),
    }, ['name']),

    run(p: Record<string, unknown>, ctx) {
        const entry = readTarget(p, ctx.doc)
        const was = entry.name
        const now = ctx.doc.rename(entry, p.name as string)
        return {objects: [now], data: {from: was, to: now}}
    },
}

export const materialCommand: CommandDefinition = {
    op: 'material',
    summary: 'Set colour and surface properties on objects.',
    description: 'Materials live in the document\'s library and objects share them (Blender\'s material datablocks): '
        + 'objects given the same look share one material on their own, so a model exports one glTF material per look, '
        + 'and changing one object never changes another. `name` assigns or edits a library material by name; '
        + '`inspect` with no object lists the library.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to change. `prefix*` and `*` work.'),
        objects: S.objectRef('Alias for `object`.'),
        name: S.string('A library material. With `object`: assign it (made from the object\'s look and these parameters '
            + 'when it does not exist; edited for every object using it when it does and parameters are given). Without '
            + '`object`: edit it for every object using it. Without `name`, objects with equal looks share one material '
            + 'on their own, and changing one object never changes another.'),
        slot: S.integer('The material slot to set on an object with several (a joined object). Default: every slot.', {minimum: 0}),
        color: S.string('Base colour, any CSS colour string.'),
        metalness: S.number('0 for a dielectric, 1 for bare metal.', {minimum: 0, maximum: 1}),
        roughness: S.number('0 mirror-smooth, 1 fully diffuse.', {minimum: 0, maximum: 1}),
        opacity: S.number('1 is opaque. Below 1 turns on transparency.', {minimum: 0, maximum: 1}),
        flatShading: S.boolean('Render facets flat, without smoothing across them.'),
        wireframe: S.boolean('Draw edges only.'),
        shading: S.enum('Per-face shading written into the mesh, re-baked immediately.',
            ['auto', 'flat', 'smooth']),
        preset: S.enum('A product surface: colour, roughness, metalness, transmission and a tiling relief (normal map) '
            + 'measured from a reference product. Other parameters given with it override it. Relief needs UVs: run '
            + '`uv {object, size}` first, size being one relief tile in scene units (14 mm for leather, 8 for plastic grain, 6 for rubber - RELIEF_TILE_MM).',
        Object.keys(MATERIAL_PRESETS)),
        transmission: S.number('0..1: light passing through (glass). Needs `ior`.', {minimum: 0, maximum: 1}),
        ior: S.number('Index of refraction, 1.5 for glass.', {minimum: 1, maximum: 2.333}),
        thickness: S.number('Thickness for transmission, in scene units.', {minimum: 0}),
        emissive: S.string('Emitted colour (a lit screen), any CSS colour.'),
        emissiveIntensity: S.number('Emission strength.', {minimum: 0}),
        clearcoat: S.number('0..1: a clear coat over the base (car paint, lacquer, varnish). The `car-paint` preset sets 1.', {minimum: 0, maximum: 1}),
        clearcoatRoughness: S.number('Roughness of the clear coat: 0 polished.', {minimum: 0, maximum: 1}),
        sheen: S.number('0..1: a cloth or velvet sheen.', {minimum: 0, maximum: 1}),
        sheenColor: S.string('Colour of the sheen, any CSS colour.'),
        sheenRoughness: S.number('Roughness of the sheen.', {minimum: 0, maximum: 1}),
        relief: {
            type: 'object', description: 'A tiling relief as a normal map: `pattern` leather, grain or rubber; `strength` '
                + 'the normal scale (0.1-0.5); `pattern: "none"` removes it. One tile per UV unit.',
            properties: {
                pattern: {type: 'string', enum: ['leather', 'grain', 'rubber', 'none']},
                strength: {type: 'number', minimum: 0, maximum: 2},
            },
            required: ['pattern'],
            additionalProperties: false,
        },
    }),

    run(p: Record<string, unknown>, ctx) {
        const name = p.name as string | undefined
        if (p.preset !== undefined && !MATERIAL_PRESETS[p.preset as string]) throw new Error(`unknown preset "${p.preset}"`)
        const hasParams = MATERIAL_PARAMS.some(k => p[k] !== undefined)

        // `name` alone: edit a library material, for every object that uses it
        if (p.object === undefined && p.objects === undefined) {
            if (!name) throw new Error('give `object` (the objects to change) or `name` (a library material to edit for all its users)')
            const cur = ctx.doc.materialSpec(name)
            if (!cur) throw new Error(`no material "${name}" in the library (it has: ${Object.keys(ctx.doc.materials).join(', ') || 'nothing'})`)
            if (hasParams) ctx.doc.setMaterial(name, withParams(cur, p, ctx))
            const users = ctx.doc.entries.filter(e => e.mesh.materials.includes(name)).map(e => e.name)
            return {objects: users, data: {material: name, users: users.length}}
        }

        const targets = readTargets(p, ctx.doc)
        // `name` with objects: the named material, edited first when parameters come with it (once, for all)
        if (name) {
            const existing = ctx.doc.materialSpec(name)
            if (existing && hasParams) ctx.doc.setMaterial(name, withParams(existing, p, ctx))
        }
        const changed: string[] = []
        const assigned = new Set<string>()
        for (const entry of targets) {
            const slots = entry.mesh.materials.length ? [...entry.mesh.materials] : ['']
            const slot = p.slot as number | undefined
            if (slot !== undefined && slot >= slots.length) throw new Error(`"${entry.name}" has ${slots.length} material slot(s); slot ${slot} does not exist`)
            for (const i of slot !== undefined ? [slot] : slots.map((_, k) => k)) {
                const cur = ctx.doc.materialSpec(slots[i]) ?? defaultSpec()
                if (name) {
                    if (!ctx.doc.materialSpec(name)) ctx.doc.setMaterial(name, withParams(cur, p, ctx))
                    slots[i] = name
                } else {
                    // copy-on-write: the look this slot would have, shared with any slot that already has it
                    const base = (p.preset as string | undefined) ?? slots[i] ?? 'material'
                    slots[i] = ctx.doc.materialFor(withParams(cur, p, ctx), base)
                }
                assigned.add(slots[i])
            }
            const relief = p.relief as {pattern: string} | undefined ?? (p.preset ? MATERIAL_PRESETS[p.preset as string].relief : undefined)
            if (relief && relief.pattern !== 'none' && ctx.viewer.renderManager?.webglRenderer && !entry.mesh.attributes.get('uv')) {
                ctx.warn(`"${entry.name}" has no UVs, so its relief will not show - run \`uv\` on it`)
            }
            const slotsChanged = slots.length !== entry.mesh.materials.length || slots.some((n, i) => n !== entry.mesh.materials[i])
            if (slotsChanged || p.shading !== undefined) {
                const mesh = entry.mesh.clone()
                mesh.materials = slots
                if (p.shading !== undefined) setShading(mesh, p.shading as 'flat' | 'smooth' | 'auto')
                ctx.doc.setMesh(entry, mesh)
            }
            changed.push(entry.name)
        }
        return {objects: changed, data: {count: changed.length, materials: [...assigned]}}
    },
}

/** The `material` parameters that change a look (the rest say where it goes). */
const MATERIAL_PARAMS = ['color', 'metalness', 'roughness', 'opacity', 'flatShading', 'wireframe', 'preset', 'transmission',
    'ior', 'thickness', 'emissive', 'emissiveIntensity', 'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenColor',
    'sheenRoughness', 'relief']

/**
 * A spec with the command's parameters applied: the preset's values first (a preset without transmission, a coat,
 * a sheen or a relief takes them off), then each parameter given.
 */
function withParams(spec: MaterialSpec, p: Record<string, unknown>, ctx: CommandContext): MaterialSpec {
    const out: MaterialSpec = JSON.parse(JSON.stringify(spec))
    const preset = p.preset !== undefined ? MATERIAL_PRESETS[p.preset as string] : undefined
    const v = <T>(k: string, fromPreset?: T): T | undefined => (p[k] !== undefined ? p[k] as T : fromPreset)
    const lin = (css: string) => new Color(css).toArray() as [number, number, number]
    const color = v<string>('color', preset?.color)
    if (color !== undefined) out.color = lin(color)
    const metalness = v<number>('metalness', preset?.metalness)
    if (metalness !== undefined) out.metalness = metalness
    const roughness = v<number>('roughness', preset?.roughness)
    if (roughness !== undefined) out.roughness = roughness
    const transmission = v<number>('transmission', preset?.transmission ?? (preset ? 0 : undefined))
    if (transmission !== undefined) out.transmission = transmission
    const ior = v<number>('ior', preset?.ior)
    if (ior !== undefined) out.ior = ior
    const thickness = v<number>('thickness', preset?.thickness)
    if (thickness !== undefined) out.thickness = thickness
    const emissive = v<string>('emissive', preset?.emissive)
    if (emissive !== undefined) out.emissive = lin(emissive)
    const emissiveIntensity = v<number>('emissiveIntensity', preset?.emissiveIntensity)
    if (emissiveIntensity !== undefined) out.emissiveIntensity = emissiveIntensity
    const clearcoat = v<number>('clearcoat', preset?.clearcoat ?? (preset ? 0 : undefined))
    if (clearcoat !== undefined) out.clearcoat = clearcoat
    const clearcoatRoughness = v<number>('clearcoatRoughness', preset?.clearcoatRoughness ?? (preset ? 0 : undefined))
    if (clearcoatRoughness !== undefined) out.clearcoatRoughness = clearcoatRoughness
    const sheen = v<number>('sheen', preset?.sheen ?? (preset ? 0 : undefined))
    if (sheen !== undefined) out.sheen = sheen
    const sheenColor = v<string>('sheenColor', preset?.sheenColor)
    if (sheenColor !== undefined) out.sheenColor = lin(sheenColor)
    const sheenRoughness = v<number>('sheenRoughness', preset?.sheenRoughness)
    if (sheenRoughness !== undefined) out.sheenRoughness = sheenRoughness
    const relief = (p.relief as {pattern: string, strength?: number} | undefined)
        ?? (preset ? preset.relief ? {pattern: preset.relief.pattern, strength: preset.relief.strength} : {pattern: 'none'} : undefined)
    if (relief) {
        if (relief.pattern === 'none') out.normalMap = null
        else if (!ctx.viewer.renderManager?.webglRenderer) {
            // the Node polyfill's canvas cannot encode images, so a texture would make the GLB unsavable
            // (issues/open/modelling-tools/modelling-node-texture-export.md)
            ctx.warn('relief maps need a browser session (a Node session cannot encode textures); left without one')
        } else {
            const t = reliefNormalTexture(relief.pattern as SurfacePattern)
            libraryTextures.set(t.uuid, t)
            const k = relief.strength ?? 0.3
            out.normalMap = {uuid: t.uuid, scale: [k, k]}
        }
    }
    if (p.opacity !== undefined) {
        out.opacity = p.opacity as number
        out.transparent = (p.opacity as number) < 1
    }
    if (p.flatShading !== undefined) out.flatShading = p.flatShading as boolean
    if (p.wireframe !== undefined) out.wireframe = p.wireframe as boolean
    return out
}

export const selectCommand: CommandDefinition = {
    op: 'select',
    summary: 'Select or deselect an object in the viewport.',
    description: 'Selection drives the transform gizmo and is what `camera {fit: "selected"}` '
        + 'frames. It needs `PickingPlugin`; without it the command reports a warning.',
    mutates: false,
    schema: schema({
        object: S.objectRef('The object to select. Omit with `selected: false` to clear.'),
        objects: S.objectRef('Alias for `object`.'),
        selected: S.boolean('Default true.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const picking = ctx.viewer.getPlugin<any>('Picking')
        if (!picking) {
            ctx.warn('PickingPlugin is not loaded, so there is nothing to select into')
            return {data: {selected: null}}
        }
        const selected = p.selected === undefined ? true : p.selected as boolean
        if (!selected || (p.object === undefined && p.objects === undefined)) {
            picking.setSelectedObject(null)
            return {data: {selected: null}}
        }
        const entry = readTarget(p, ctx.doc)
        picking.setSelectedObject(entry.object)
        return {objects: [entry.name], data: {selected: entry.name}}
    },
}

const LIGHT_TYPES = ['directional', 'point', 'spot', 'ambient'] as const

export const lightCommand: CommandDefinition = {
    op: 'light',
    summary: 'Add or update a light.',
    mutates: false,
    schema: schema({
        name: S.string('Name of the light. An existing light with this name is updated in place.'),
        type: S.enum('Light type. Required when creating.', LIGHT_TYPES),
        position: S.vec3('World position.'),
        target: S.vec3('World point a directional or spot light aims at (the light turns to face it).'),
        color: S.string('Any CSS colour string.'),
        intensity: S.number('Light intensity.'),
        distance: S.number('Point and spot falloff distance. 0 means no limit.'),
        decay: S.number('Point and spot decay exponent. 2 is physical.'),
        angle: S.number('Spot cone half-angle in radians.'),
        castShadow: S.boolean('Cast shadows from this light.'),
        remove: S.boolean('Delete the named light instead of updating it.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const name = (p.name as string) ?? `${p.type ?? 'light'}`
        const scene = ctx.viewer.scene
        let light = scene.modelRoot.children.find(
            c => c.name === name && (c as IObject3D).isLight) as any

        if (p.remove) {
            if (!light) throw new Error(`no light named "${name}"`)
            light.removeFromParent()
            light.dispose?.()
            return {data: {removed: name}}
        }

        if (!light) {
            const type = p.type as typeof LIGHT_TYPES[number]
            if (!type) throw new Error('creating a light needs a `type`')
            light = type === 'point' ? new PointLight2()
                : type === 'spot' ? new SpotLight2()
                    : type === 'ambient' ? new AmbientLight2()
                        : new DirectionalLight2()
            light.name = name
            // Derived, not random, so a replayed session exports the same file (see `stableUuid`).
            safeSetProperty(light, 'uuid', ctx.doc.stableUuid(`light/${name}`), true, true)
            if (light.shadow?.camera) safeSetProperty(light.shadow.camera, 'uuid', ctx.doc.stableUuid(`light/${name}/shadow`), true, true)
            if (light.target) safeSetProperty(light.target, 'uuid', ctx.doc.stableUuid(`light/${name}/target`), true, true)
            scene.addObject(light as IObject3D, {autoScale: false, autoCenter: false})
        }

        if (p.position !== undefined) light.position.set(...readVec3(p.position, [0, 0, 0], 'position'))
        if (p.target !== undefined && light.target) {
            light.userData.__modellingTarget = readVec3(p.target, [0, 0, 0], 'target')
        }
        // threepipe's directional and spot lights keep their target as a child at (0, 0, -1), as glTF's
        // KHR_lights_punctual does: the light shines down its own -z. So `target` (a world point) turns the light to
        // face it, rather than moving the child - which would put a world point in the light's local space. A light
        // that was aimed keeps aiming at the same point when only its position changes.
        const aim = light.userData.__modellingTarget as [number, number, number] | undefined
        if (aim && light.target && (p.target !== undefined || p.position !== undefined)) {
            light.updateMatrixWorld?.(true)
            light.lookAt(new Vector3(...aim))
            light.updateMatrixWorld?.(true)
        }
        if (p.color !== undefined) light.color = new Color(p.color as string)
        if (p.intensity !== undefined) light.intensity = p.intensity as number
        if (p.distance !== undefined) light.distance = p.distance as number
        if (p.decay !== undefined) light.decay = p.decay as number
        if (p.angle !== undefined) light.angle = p.angle as number
        if (p.castShadow !== undefined) light.castShadow = p.castShadow as boolean
        light.setDirty?.()
        ctx.viewer.setDirty()

        return {objects: [name], data: {name, type: p.type ?? light.type}}
    },
}

export const lightingCommand: CommandDefinition = {
    op: 'lighting',
    summary: 'Scene-wide lighting: environment map, its intensity, and shadow map resolution.',
    mutates: false,
    schema: schema({
        environment: S.string('URL of an HDR or EXR environment map to load.'),
        environmentIntensity: S.number('Environment light intensity.'),
        background: S.string('Background colour, or `environment` to show the environment map.'),
        shadowResolution: S.integer('Shadow map size for every shadow-casting light.'),
    }),

    async run(p: Record<string, unknown>, ctx) {
        const viewer = ctx.viewer
        if (p.environment !== undefined) await viewer.setEnvironmentMap(p.environment as string)
        if (p.environmentIntensity !== undefined) {
            viewer.scene.environmentIntensity = p.environmentIntensity as number
        }
        if (p.background !== undefined) {
            if (p.background === 'environment') viewer.scene.background = 'environment'
            else viewer.scene.setBackgroundColor(p.background as string)
        }
        if (p.shadowResolution !== undefined) {
            const size = p.shadowResolution as number
            let count = 0
            viewer.scene.modelRoot.traverse((o: any) => {
                if (!o.isLight || !o.shadow) return
                o.shadow.mapSize.set(size, size)
                o.shadow.map?.dispose()
                o.shadow.map = null
                count++
            })
            if (!count) ctx.warn('no shadow-casting lights to resize')
        }
        viewer.setDirty()
        return {data: {environmentIntensity: viewer.scene.environmentIntensity}}
    },
}

export const displayCommand: CommandDefinition = {
    op: 'display',
    summary: 'Viewport display: shading mode, helpers, background.',
    description: '`solid` renders everything in a flat neutral colour, which is the mode to use '
        + 'when judging a silhouette against a reference; `material` shows the real materials.',
    mutates: false,
    schema: schema({
        mode: S.enum('Shading mode.', ['material', 'solid', 'wireframe']),
        helpers: S.boolean('Show light and camera helpers.'),
        environmentIntensity: S.number('Shortcut for the same field on `lighting`.'),
        background: S.string('Background colour, or `environment`.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const viewer = ctx.viewer
        if (p.mode !== undefined) {
            const mode = p.mode as 'material' | 'solid' | 'wireframe'
            // on the library's live materials, so a later material edit or undo keeps the viewport mode
            ctx.doc.displayMode = mode
            ctx.plugin.displayMode = mode
        }
        if (p.helpers !== undefined) {
            const widgets = viewer.getPlugin<any>('Object3DWidgetsPlugin')
            if (widgets) widgets.enabled = p.helpers as boolean
            else ctx.warn('Object3DWidgetsPlugin is not loaded, so there are no helpers to toggle')
        }
        if (p.environmentIntensity !== undefined) {
            viewer.scene.environmentIntensity = p.environmentIntensity as number
        }
        if (p.background !== undefined) {
            if (p.background === 'environment') viewer.scene.background = 'environment'
            else viewer.scene.setBackgroundColor(p.background as string)
        }
        viewer.setDirty()
        return {data: {mode: ctx.plugin.displayMode}}
    },
}

export const sceneCommands = [
    renameCommand, materialCommand, selectCommand, lightCommand, lightingCommand, displayCommand,
]
