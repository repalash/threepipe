import {DirectionalLight2, Vector3} from 'threepipe'

/**
 * A light of a {@link StudioLightingRig}: where it comes from around the subject (degrees: `azimuth` from +z, the
 * subject's front, toward +x; `elevation` above the horizon), its colour (linear RGB) and intensity.
 */
export interface StudioLight {
    azimuth: number
    elevation: number
    color: [number, number, number]
    intensity: number
}

/**
 * A studio for cinematic renders of volumes ({@link VolumeMaterial.lightModel} `cinematic`), linear RGB:
 * - `key`: the main light, which casts the soft shadows through the {@link LightCache};
 * - `rim`: a light from behind that draws the outline. It has no shadow, so it lights the inside evenly: keep it well
 *   under the key;
 * - `softbox`, `floor`: the fill from above and from below ({@link VolumeMaterial.cloudSkyLight} and
 *   {@link VolumeMaterial.cloudGroundLight}), which lifts the shadows;
 * - `backdrop`: the background colour (CSS, sRGB); near black, as cinematic medical renders are shown, with a
 *   vignette for the falloff;
 * - `exposure`: in stops, for the tone mapping.
 */
export interface StudioLightingRig {
    name: string
    key: StudioLight
    rim: StudioLight
    softbox: [number, number, number]
    floor: [number, number, number]
    backdrop: string
    exposure: number
}

export type StudioLightingName = 'studio' | 'clinical' | 'dramatic' | 'amber'

/**
 * The studios: a warm key from the front and a cool rim (`studio`), bright and even with a strong fill
 * (`clinical`), a low side key with deep shadows (`dramatic`), and an orange key with a teal rim (`amber`).
 */
export const studioLightingRigs: Record<StudioLightingName, StudioLightingRig> = {
    studio: {
        name: 'Studio',
        key: {azimuth: -40, elevation: 38, color: [1, 0.93, 0.84], intensity: 6},
        rim: {azimuth: 150, elevation: 25, color: [0.62, 0.78, 1], intensity: 1.2},
        softbox: [0.3, 0.31, 0.34], floor: [0.1, 0.08, 0.07],
        backdrop: '#0b0c10',
        exposure: 0.3,
    },
    clinical: {
        name: 'Clinical',
        key: {azimuth: -15, elevation: 45, color: [1, 1, 1], intensity: 5},
        rim: {azimuth: 165, elevation: 35, color: [0.95, 0.97, 1], intensity: 1},
        softbox: [0.55, 0.56, 0.58], floor: [0.22, 0.22, 0.22],
        backdrop: '#16181c',
        exposure: 0.1,
    },
    dramatic: {
        name: 'Dramatic',
        key: {azimuth: -82, elevation: 14, color: [1, 0.9, 0.78], intensity: 8},
        rim: {azimuth: 125, elevation: 18, color: [0.7, 0.85, 1], intensity: 2},
        softbox: [0.06, 0.065, 0.075], floor: [0.02, 0.017, 0.015],
        backdrop: '#050506',
        exposure: 0.3,
    },
    amber: {
        name: 'Amber',
        key: {azimuth: -55, elevation: 24, color: [1, 0.72, 0.42], intensity: 7},
        rim: {azimuth: 140, elevation: 30, color: [0.3, 0.78, 0.86], intensity: 2},
        softbox: [0.08, 0.12, 0.13], floor: [0.1, 0.06, 0.03],
        backdrop: '#06090a',
        exposure: 0.3,
    },
}

/**
 * The direction toward a {@link StudioLight} in world space (+y up, +z the subject's front).
 */
export function studioLightDirection(light: Pick<StudioLight, 'azimuth' | 'elevation'>): Vector3 {
    const a = light.azimuth * Math.PI / 180, e = light.elevation * Math.PI / 180
    return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
}

/**
 * The key and rim lights of a rig, `distance` from `target` (default the origin): the key casts shadows, so the
 * volume's {@link LightCache} takes it (`findShadowLight`). Add them to the scene, and remove the old ones when the rig
 * changes.
 */
export function createStudioLights(rig: StudioLightingRig, distance = 10, target = new Vector3()): {key: DirectionalLight2, rim: DirectionalLight2} {
    const make = (l: StudioLight, name: string, shadow: boolean) => {
        const light = new DirectionalLight2()
        light.name = name
        light.color.setRGB(l.color[0], l.color[1], l.color[2])
        light.intensity = l.intensity
        light.position.copy(studioLightDirection(l)).multiplyScalar(distance).add(target)
        // threepipe's directional lights carry their target as a child: turn the light to the target instead
        light.lookAt(target)
        light.castShadow = shadow
        return light
    }
    return {key: make(rig.key, `${rig.name} key`, true), rim: make(rig.rim, `${rig.name} rim`, false)}
}
