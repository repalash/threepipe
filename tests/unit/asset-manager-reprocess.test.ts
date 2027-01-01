/**
 * AssetManager replaces the three.js cameras and lights of an imported object with its own. One that was replaced before
 * (it is in another object now) gets the same replacement, of its own type.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {DirectionalLight, EventDispatcher, Group, Object3D, OrthographicCamera, PerspectiveCamera, PointLight, SpotLight} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

function setup() {
    const viewer = Object.assign(new EventDispatcher<any>(), {scene: new EventDispatcher<any>(), getPlugin: () => undefined, forPlugin: () => undefined, canvas: undefined, console}) as any
    const manager = new tp.AssetManager(viewer)
    return async(...children: Object3D[]) => {
        const group = new Group().add(...children)
        await manager.importer.processRaw(group as any, {})
        return group
    }
}

describe('AssetManager: cameras and lights of an object imported again', () => {
    test.each([
        ['SpotLight', () => new SpotLight(), 'isSpotLight', 'iLight'],
        ['DirectionalLight', () => new DirectionalLight(), 'isDirectionalLight', 'iLight'],
        ['PointLight', () => new PointLight(), 'isPointLight', 'iLight'],
        ['OrthographicCamera', () => new OrthographicCamera(), 'isOrthographicCamera', 'iCamera'],
        ['PerspectiveCamera', () => new PerspectiveCamera(), 'isPerspectiveCamera', 'iCamera'],
    ])('%s', async(_, create, flag, cache) => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const process = setup()
        const source: any = create()
        source.add(new Object3D())
        const first = await process(source)
        const replaced: any = first.children[0]
        expect(replaced).not.toBe(source)
        expect(replaced[flag]).toBe(true)
        expect(source[cache]).toBe(replaced)

        const childCount = replaced.children.length

        source.position.set(1, 2, 3)
        const second = await process(new Object3D(), source)
        expect(second.children.length).toBe(2)
        expect(second.children[1]).toBe(replaced)
        expect(replaced[flag]).toBe(true)
        expect(replaced.parent).toBe(second)
        expect(first.children).toEqual([]) // in one place only
        expect(replaced.children.length).toBe(childCount) // not added twice
        if (replaced.target?.isObject3D) expect(replaced.target.parent).toBe(replaced) // it turns with the light
        expect(replaced.position.toArray()).toEqual([1, 2, 3])
    })
})
