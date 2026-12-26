import {describe, expect, test, vi} from 'vitest'
import {AnimationClip, EventDispatcher, NumberKeyframeTrack, Object3D} from 'three'
import {GLTFAnimationPlugin} from './GLTFAnimationPlugin'
import {FrameFadePlugin} from '../pipeline/FrameFadePlugin'

// the parts of a viewer the scene update uses: the model root
function fakeViewer(modelRoot: Object3D) {
    const v = new EventDispatcher<any>() as any
    v.scene = new EventDispatcher<any>()
    v.scene.modelRoot = modelRoot
    return v
}

const clip = (name: string) => new AnimationClip(name, 1, [new NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])])

describe('GLTFAnimationPlugin scene update', () => {
    test('scene updates with the same clips add the animation once and do not refresh the UI', () => {
        const root = new Object3D()
        root.animations = [clip('a'), clip('b')]
        const plugin = new GLTFAnimationPlugin() as any
        plugin._viewer = fakeViewer(root)
        let refreshes = 0
        plugin.uiConfig.uiRefresh = () => refreshes++

        plugin._sceneUpdate({})
        expect(plugin.animations.length).toBe(1)
        expect(plugin.animations[0].actions.length).toBe(2)
        expect(refreshes).toBe(1)

        // an object move sends a scene update each frame
        for (let i = 0; i < 5; i++) plugin._sceneUpdate({})
        expect(plugin.animations.length).toBe(1)
        expect(refreshes).toBe(1)
    })

    test('a clip added later is picked up, with the same actions for the old clips', () => {
        const root = new Object3D()
        root.animations = [clip('a')]
        const plugin = new GLTFAnimationPlugin() as any
        plugin._viewer = fakeViewer(root)
        plugin._sceneUpdate({})
        const first = plugin.animations[0].actions[0]

        root.animations.push(clip('b'))
        plugin._sceneUpdate({})
        expect(plugin.animations.length).toBe(1)
        expect(plugin.animations[0].actions.length).toBe(2)
        expect(plugin.animations[0].actions[0]).toBe(first)
    })
})

describe('GLTFAnimationPlugin cleared clips', () => {
    test('clearing the model root\'s clips drops its entry, its actions and their bindings', () => {
        const root = new Object3D()
        root.animations = [clip('a'), clip('b')]
        const plugin = new GLTFAnimationPlugin() as any
        plugin._viewer = fakeViewer(root)
        const removed: any[] = []
        plugin.addEventListener('removeAnimation', (e: any) => removed.push(e.animation))

        plugin._sceneUpdate({})
        const old = plugin.animations[0]
        old.actions.forEach((a: any) => a.play()) // binds the tracks to the objects
        expect(old.mixer.stats.actions.total).toBe(2)
        expect(old.mixer.stats.bindings.total).toBe(1)
        expect(plugin.animationDuration).toBe(Infinity) // loops for ever by default

        // a viewer reused for the next scene: the scene is cleared, and the root's clips with it
        root.animations = []
        plugin._sceneUpdate({})
        expect(plugin.animations).toEqual([])
        expect(removed).toEqual([old])
        expect(old.mixer.stats.actions.total).toBe(0)
        expect(old.mixer.stats.bindings.total).toBe(0)
        expect(plugin.animationDuration).toBe(0)

        // more updates of the empty scene do nothing
        plugin._sceneUpdate({})
        expect(removed.length).toBe(1)

        // the next scene's clips get a new entry, without the old actions
        root.animations = [clip('c')]
        plugin._sceneUpdate({})
        expect(plugin.animations.length).toBe(1)
        expect(plugin.animations[0]).not.toBe(old)
        expect(plugin.animations[0].actions.map((a: any) => a.getClip().name)).toEqual(['c'])
    })

    test('clips replaced by others in one update: the old actions are freed from the mixer', () => {
        const root = new Object3D()
        root.animations = [clip('a'), clip('b')]
        const plugin = new GLTFAnimationPlugin() as any
        plugin._viewer = fakeViewer(root)
        plugin._sceneUpdate({})
        const entry = plugin.animations[0]
        entry.actions.forEach((a: any) => a.play())
        const kept = root.animations[1]
        root.animations = [kept, clip('c')]
        plugin._sceneUpdate({})
        expect(plugin.animations[0]).toBe(entry)
        expect(entry.actions.map((a: any) => a.getClip().name)).toEqual(['b', 'c'])
        expect(entry.mixer.stats.actions.total).toBe(2)
    })

    test('a removed object\'s entry is dropped the same way, and the duration follows', () => {
        const plugin = new GLTFAnimationPlugin() as any
        plugin._viewer = fakeViewer(new Object3D())
        const a = new Object3D(), b = new Object3D()
        a.animations = [clip('a')]
        b.animations = [new AnimationClip('b', 3, [new NumberKeyframeTrack('.position[x]', [0, 3], [0, 1])])]
        plugin.loopAnimations = false
        plugin._objectAdd({object: a})
        plugin._objectAdd({object: b})
        expect(plugin.animationDuration).toBe(3)
        const entry = plugin.animations[1]
        entry.actions[0].play()
        plugin._objectRemove({object: b})
        expect(plugin.animations.map((x: any) => x.object)).toEqual([a])
        expect(entry.mixer.stats.actions.total).toBe(0)
        expect(plugin.animationDuration).toBe(1)
    })

    test('clearing the clips while playing does not play again', () => {
        const root = new Object3D()
        root.animations = [clip('a')]
        const plugin = new GLTFAnimationPlugin() as any
        const viewer = fakeViewer(root)
        viewer.setDirty = () => undefined
        plugin._viewer = viewer
        plugin.autoplayOnLoadForce = true
        plugin._sceneUpdate({})
        expect(plugin.animationState).toBe('playing')
        const play = vi.spyOn(plugin, 'playAnimation')
        root.animations = []
        plugin._sceneUpdate({})
        expect(play).not.toHaveBeenCalled()
        expect(plugin.animations).toEqual([])
    })
})

describe('GLTFAnimationPlugin converge-mode recording', () => {
    test('the recording step keeps the animation speed', () => {
        const root = new Object3D()
        root.animations = [clip('a')]
        const plugin = new GLTFAnimationPlugin() as any
        const viewer = fakeViewer(root)
        // a converge-mode recording at 30 fps: each frame steps 1/30 s
        const progressive = {postFrameConvergedRecordingDelta: () => 1 / 30}
        viewer.getPlugin = (t: string) => t === 'Progressive' ? progressive : undefined
        viewer.renderManager = {resetShadows: () => undefined}
        viewer.setDirty = () => undefined
        plugin._viewer = viewer
        Object.defineProperty(plugin, 'pageScrollTime', {get: () => 0}) // reads the page, which the node setup has not
        plugin._sceneUpdate({})
        plugin._animationState = 'playing'
        plugin.animationSpeed = 2
        plugin._postFrame()
        expect(plugin._animationTime).toBeCloseTo(2 / 30)
    })
})

describe('GLTFAnimationPlugin frame fade', () => {
    test('the frame fade is off while the animation plays, and on again when it stops', () => {
        const root = new Object3D()
        root.animations = [clip('a')]
        const plugin = new GLTFAnimationPlugin() as any
        const viewer = fakeViewer(root)
        const frameFade = new FrameFadePlugin()
        viewer.getPlugin = (t: string) => t === FrameFadePlugin.PluginType ? frameFade : undefined
        viewer.renderManager = {resetShadows: () => undefined}
        viewer.setDirty = () => undefined
        plugin._viewer = viewer
        Object.defineProperty(plugin, 'pageScrollTime', {get: () => 0}) // reads the page, which the node setup has not
        plugin._sceneUpdate({})
        plugin._animationState = 'playing'
        plugin._postFrame()
        expect(frameFade.isDisabled()).toBe(true)
        plugin._animationState = 'paused'
        plugin._postFrame()
        expect(frameFade.isDisabled()).toBe(false)
    })

    test('removing the plugin while the animation plays turns the frame fade on again', () => {
        const root = new Object3D()
        root.animations = [clip('a')]
        const plugin = new GLTFAnimationPlugin() as any
        const viewer = fakeViewer(root)
        const frameFade = new FrameFadePlugin()
        viewer.getPlugin = (t: string) => t === FrameFadePlugin.PluginType ? frameFade : undefined
        viewer.renderManager = {resetShadows: () => undefined}
        viewer.setDirty = () => undefined
        viewer.object3dManager = Object.assign(new EventDispatcher<any>(), {getObjects: () => []})
        plugin._viewer = viewer
        Object.defineProperty(plugin, 'pageScrollTime', {get: () => 0}) // reads the page, which the node setup has not
        plugin._sceneUpdate({})
        plugin._animationState = 'playing'
        plugin._postFrame()
        expect(frameFade.isDisabled()).toBe(true)
        vi.stubGlobal('window', {removeEventListener: () => undefined}) // onRemove removes its page scroll listeners
        try {
            plugin.onRemove(viewer)
        } finally {
            vi.unstubAllGlobals()
        }
        expect(frameFade.isDisabled()).toBe(false)
    })
})
