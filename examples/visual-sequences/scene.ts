import {
    BoxGeometry, DirectionalLight2, HemisphereLight2, Mesh, PhysicalMaterial, PlaneGeometry, SphereGeometry, ThreeViewer,
} from 'threepipe'

export const frameCount = 24

/** A camera that swings slowly, and a pose for each frame, so each run renders the same sequence. */
export function setupScene(viewer: ThreeViewer) {
    const add = (geometry: BoxGeometry | PlaneGeometry | SphereGeometry, color: string, x: number, y: number, z: number) => {
        const mesh = new Mesh(geometry, new PhysicalMaterial({color, roughness: 0.7}))
        mesh.position.set(x, y, z)
        viewer.scene.addObject(mesh)
        return mesh
    }
    add(new PlaneGeometry(9, 9), '#8fa3a0', 0, 0, 0).rotation.x = -Math.PI / 2
    const rug = add(new PlaneGeometry(2.9, 2.1), '#d9774f', 0.9, 0, 0.7)
    rug.rotation.x = -Math.PI / 2
    add(new BoxGeometry(1.2, 1.2, 1.2), '#efe3c8', -1.35, 0.6, 0)
    const ball = add(new SphereGeometry(0.5, 48, 24), '#26706c', 0.8, 0.5, 0.5)
    for (let i = 0; i < 9; i++) add(new BoxGeometry(0.1, 1, 0.1), '#efe3c8', i * 0.5 - 2, 0.5, -1.6)
    viewer.scene.addObject(new HemisphereLight2(0xffffff, 0x8899aa, 1.2))
    const sun = new DirectionalLight2(0xfff2e4, 2)
    sun.position.set(3, 6, 4)
    viewer.scene.addObject(sun)

    const camera = viewer.scene.mainCamera
    return (mode: string, frame: number) => {
        // The rug at the height of the floor: each pixel shows whichever of the two wins the depth test.
        rug.position.y = mode === 'depth' ? 0 : 0.01
        sun.intensity = mode === 'light' ? frame % 2 ? 2.05 : 1.95 : 2
        ball.position.x = mode === 'pop' && frame === 9 ? 0.812 : 0.8
        const angle = 0.3 + 0.12 * Math.sin(2 * Math.PI * frame / frameCount)
        camera.position.set(6.4 * Math.sin(angle), 2.9, 6.4 * Math.cos(angle))
        camera.target.set(0, 0.45, 0)
        camera.setDirty()
    }
}
