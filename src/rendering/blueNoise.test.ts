import {describe, expect, it} from 'vitest'
import {NearestFilter, RepeatWrapping} from 'three'
import {makeBlueNoiseTexture} from './blueNoise'

describe('makeBlueNoiseTexture', () => {
    const tex = makeBlueNoiseTexture()
    const data = tex.image.data as Uint8Array

    it('is a 64x64 RGBA tile that repeats, read texel by texel', () => {
        expect(tex.image.width).toBe(64)
        expect(tex.image.height).toBe(64)
        expect(data.length).toBe(64 * 64 * 4)
        expect(tex.wrapS).toBe(RepeatWrapping)
        expect(tex.wrapT).toBe(RepeatWrapping)
        expect(tex.minFilter).toBe(NearestFilter)
        expect(tex.magFilter).toBe(NearestFilter)
    })

    it('has each channel uniform over the 256 levels (16 texels each)', () => {
        for (let c = 0; c < 4; c++) {
            const counts = new Array(256).fill(0)
            for (let i = c; i < data.length; i += 4) counts[data[i]]++
            expect(counts.every(k => k === 16)).toBe(true)
        }
    })

    it('is blue in each channel: the means of 8x8 blocks vary far less than those of white noise', () => {
        // white noise of 0..255 (variance 5461): block means of 64 texels vary by 5461 / 64 = 85 (this tile: 8 to 11); blue noise has
        // little power at low frequencies, so its block means are close to 127.5
        for (let c = 0; c < 4; c++) {
            let variance = 0
            for (let by = 0; by < 64; by += 8) for (let bx = 0; bx < 64; bx += 8) {
                let sum = 0
                for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) sum += data[(y * 64 + x) * 4 + c]
                variance += (sum / 64 - 127.5) ** 2 / 64
            }
            expect(variance).toBeLessThan(85 / 5)
        }
    })
})
