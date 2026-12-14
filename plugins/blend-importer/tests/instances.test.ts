/**
 * Collection instances are clones of one template: a sun or spot light in the collection must aim at its own
 * copied target, as the original does, not at a detached clone (three's SpotLight.copy).
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {cloneWithTargets} from '../src/loader'

describe('collection instance copies', () => {
    it('aim their lights at the copied targets', () => {
        const template = new THREE.Object3D()
        for (const l of [new THREE.SpotLight(), new THREE.DirectionalLight()]) {
            l.target.position.set(0, 0, -1)
            l.add(l.target)
            template.add(l)
        }
        const copy = cloneWithTargets(template)
        for (const light of copy.children as any[]) {
            expect(light.target.parent).toBe(light)
            expect(light.children).toEqual([light.target])
        }
        const original = template.children[0] as any
        expect(original.target.parent).toBe(original) // the template is untouched
    })
})
