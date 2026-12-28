/**
 * Where an external image is looked for (`blenderImagePath`): Blender's `//` paths relative to the `.blend`; a path
 * absolute on the author's disk by its file name next to the `.blend`, as Blender's Find Missing Files looks for it,
 * instead of a request to the site root (T117: `/Users/ganimede/Desktop/fx3_Panels_Bump2.jpg` in the Barcelona
 * Pavilion was fetched from `https://<site>/Users/...`).
 */
import {describe, expect, it} from 'vitest'
import {blenderImageLabel, blenderImagePath} from '../src/loader/imagePath'

describe('blenderImagePath', () => {
    it.each([
        ['//textures/wood.jpg', 'textures/wood.jpg'],
        ['//textures\\wood.jpg', 'textures/wood.jpg'],
        ['//./wood.jpg', 'wood.jpg'],
        ['//../shared/wood.jpg', '../shared/wood.jpg'],
        ['textures/wood.jpg', 'textures/wood.jpg'],
        ['./wood.jpg', 'wood.jpg'],
    ])('keeps a relative path: %s', (saved, path) => expect(blenderImagePath(saved)).toBe(path))

    it.each([
        ['/Users/ganimede/Desktop/fx3_Panels_Bump2.jpg', 'fx3_Panels_Bump2.jpg'],
        ['C:\\Users\\me\\tex\\wood.png', 'wood.png'],
        ['D:/Recursos/Texturas/Checker.png', 'Checker.png'],
        ['\\\\server\\share\\tex\\wood.png', 'wood.png'], // UNC: not Blender's `//`
        ['/home/me/wood.jpg', 'wood.jpg'],
    ])('looks for an absolute path by its file name: %s', (saved, path) => expect(blenderImagePath(saved)).toBe(path))

    it('names the saved path in the warning when it differs', () => {
        expect(blenderImageLabel('/Users/a/b.jpg')).toBe('b.jpg (saved as /Users/a/b.jpg)')
        expect(blenderImageLabel('//tex/b.jpg')).toBe('tex/b.jpg')
        expect(blenderImageLabel('tex/b.jpg')).toBe('tex/b.jpg')
    })
})
