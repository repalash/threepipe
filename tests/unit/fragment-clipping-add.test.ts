/**
 * FragmentClippingExtensionPlugin.AddFragmentClipping fills in only the settings that a material does not have yet.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

describe('FragmentClippingExtensionPlugin.AddFragmentClipping', () => {
    test('a new material gets the defaults', () => {
        const material = new tp.PhysicalMaterial()
        tp.FragmentClippingExtensionPlugin.AddFragmentClipping(material)
        expect(material.userData._fragmentClippingExt).toMatchObject({clipEnabled: true, clipMode: tp.FragmentClippingMode.Circle, clipInvert: false})
    })

    test('enabled again, or with other params, the mode and invert stay', () => {
        const material = new tp.PhysicalMaterial()
        const add = tp.FragmentClippingExtensionPlugin.AddFragmentClipping
        add(material, {clipMode: tp.FragmentClippingMode.Plane, clipInvert: true})
        material.userData._fragmentClippingExt!.clipEnabled = false
        add(material) // the Enabled checkbox
        expect(material.userData._fragmentClippingExt).toMatchObject({clipEnabled: true, clipMode: tp.FragmentClippingMode.Plane, clipInvert: true})
        add(material, {clipParams: [0, 1, 0, 2]})
        expect(material.userData._fragmentClippingExt).toMatchObject({clipMode: tp.FragmentClippingMode.Plane, clipInvert: true, clipParams: [0, 1, 0, 2]})
    })
})
