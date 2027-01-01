import {expect, test} from 'vitest'
import {fitLog, fitStep} from '../../examples/peaks/forest/fit.js'
import {FixedProfile} from '../../examples/peaks/track/profile.js'
import {WAY_HOME} from '../../examples/peaks/track/wayHome.js'

const profile = new FixedProfile(WAY_HOME)

test('both GLB centre lines follow the collision curves, including the ends', () => {
    expect(profile.logs).toHaveLength(2)
    for (const log of profile.logs) {
        for (let i = 0; i <= 50; i++) {
            const t = i / 50, x = log.x0 + t * (log.x1 - log.x0)
            const ramp = log.spec.ramp
            const rest = ramp ? 0.098 + 0.064 * t ** 1.65 : 0.132 + 0.11 * (2 * t - 1) ** 2
            const [gx, gy, gz] = fitLog(log, (t - 0.5) * (ramp ? 0.28 : 0.8), rest, 0)
            expect(gx).toBeCloseTo(x, 6)
            expect(gy).toBeCloseTo(log.y(x), 6)
            expect(gz).toBe(0)
        }
    }
})

test('each of the three cut logs sits on its own rise', () => {
    const steps = profile.roots.filter(r => r.kind === 'step')
    expect(steps).toHaveLength(3)
    steps.forEach(({x}, i) => {
        const [gx, gy] = fitStep(steps, u => profile.height(u), (i - 1) * 0.065, 0.017, 0)
        expect(gx).toBeCloseTo(x, 6)
        expect(Math.abs(gy - profile.deck(x))).toBeLessThan(0.02)
    })
})
