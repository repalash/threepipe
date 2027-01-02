import type {Log, RootSpec} from '../track/profile.js'

/** The two authored centre lines, in metres. Strip off the rest curve before fitting to the drivable log. */
export function fitLog(log: Log, x: number, y: number, z: number) {
    const ramp = log.spec.ramp
    const t = x / (ramp ? 0.28 : 0.8) + 0.5
    const rest = ramp ? 0.098 + 0.064 * Math.max(0, Math.min(1, t)) ** 1.65 : 0.132 + 0.11 * (2 * t - 1) ** 2
    const side = log.spec.r / (ramp ? 0.067 : 0.073)
    const gx = log.x0 + t * (log.x1 - log.x0)
    // Keep the splinters rising just past the takeoff.
    const over = Math.max(0, gx - log.x1) * log.slope(log.x1)
    return [gx, log.y(gx) + over + (y - rest) * side * 0.82, z * side]
}

/** The three logs are one GLB. Register their centres with the three separate physics bumps. */
export function fitStep(steps: RootSpec[], height: (x: number) => number, x: number, y: number, z: number) {
    const k = Math.min(1, Math.max(-1, Math.round(x / 0.065)))
    const at = steps[1 + k].x
    return [at + (x - k * 0.065) * 25, height(at) + (y - 0.017) * 25 + 0.015, z * 25]
}

/** Recess the dirt below the three timbers. Keep the physics profile and the mesh crests unchanged. */
export function stepRecess(centres: number[], x: number, z: number) {
    if (Math.abs(z) > 1.65) return 0
    for (const centre of centres) {
        const dx = (x - centre) / 0.44
        if (Math.abs(dx) >= 1) continue
        const t = Math.max(0, (Math.abs(z) - 1.36) / 0.29)
        return 0.205 * (1 - dx * dx) ** 2 * (1 - t * t * (3 - 2 * t))
    }
    return 0
}
