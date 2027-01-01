import {CylinderGeometry, DirectionalLight2, ExtrudeGeometry, Group, HemisphereLight2, Mesh, PhysicalMaterial, Shape, ThreeViewer} from 'threepipe'

// An asymmetric, self-contained subject. The rear switch cannot be seen from the front.
export function setupCameraModel(viewer: ThreeViewer) {
    const model = new Group()
    const paint = (id: number, color: string) => {
        const m = new PhysicalMaterial({color, roughness: 0.43})
        m.userData.gBufferData = {materialId: id}
        return m
    }
    const shell = paint(1, '#f4e7cb'), teal = paint(2, '#136a68'), black = paint(3, '#191f28')
    const metal = paint(4, '#8e9ba4'), amber = paint(5, '#ff652b'), glass = paint(6, '#223853')
    const block = (x: number, y: number, z: number, w: number, h: number, depth: number, r: number, m: PhysicalMaterial) => {
        const path = new Shape(), a = w / 2, b = h / 2
        path.moveTo(-a + r, -b)
        path.lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r)
        path.lineTo(a, b - r).quadraticCurveTo(a, b, a - r, b)
        path.lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r)
        path.lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b)
        const bevel = Math.min(0.035, depth / 4)
        const mesh = new Mesh(new ExtrudeGeometry(path, {depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3}), m)
        mesh.position.set(x, y, z - depth / 2)
        model.add(mesh)
        return mesh
    }
    block(0, 0, 0, 2.8, 1.7, 0.78, 0.2, shell)
    block(0, -0.22, 0, 2.84, 1.12, 0.84, 0.14, teal)
    block(-0.94, 0.6, 0.44, 0.55, 0.3, 0.08, 0.06, black)
    block(-0.94, 0.6, 0.5, 0.39, 0.18, 0.03, 0.03, glass)
    block(0.96, 0.61, 0.44, 0.4, 0.24, 0.09, 0.04, metal)
    for (let i = 0; i < 4; i++) block(0.84 + i * 0.08, 0.61, 0.52, 0.035, 0.17, 0.025, 0.01, shell)
    block(0, -0.17, -0.46, 2.35, 0.91, 0.045, 0.08, black)
    block(-0.23, -0.17, -0.5, 1.55, 0.74, 0.03, 0.05, glass)
    const rear = block(0.88, 0, -0.54, 0.32, 0.12, 0.085, 0.06, amber)
    const shutter = new Mesh(new CylinderGeometry(0.19, 0.2, 0.14, 36), amber)
    shutter.position.set(-0.96, 0.93, 0)
    model.add(shutter)
    const lens = new Group()
    model.add(lens)
    const ring = (radius: number, z: number, m: PhysicalMaterial) => {
        const mesh = new Mesh(new CylinderGeometry(radius, radius, 0.11, 64), m)
        mesh.rotation.x = Math.PI / 2
        mesh.position.z = z
        lens.add(mesh)
    }
    ring(0.67, 0.48, black)
    ring(0.61, 0.57, metal)
    ring(0.57, 0.66, black)
    ring(0.49, 0.72, teal)
    ring(0.44, 0.77, black)
    ring(0.34, 0.8, glass)
    ring(0.23, 0.83, black)
    viewer.scene.addObject(model)
    viewer.scene.addObject(new HemisphereLight2(0xffffff, 0xc0ccdf, 1.9))
    const key = new DirectionalLight2(0xfff2e4, 2.4)
    key.position.set(4, 6, 4)
    viewer.scene.addObject(key)
    return (variant: string, parts?: {lensX: number; shutterY: number}) => {
        rear.visible = variant !== 'rear'
        lens.position.x = parts?.lensX ?? (variant === 'lens' ? 0.56 : 0.05)
        // For fitting, keep the shutter seated on the body as its height changes.
        shutter.scale.y = parts ? (parts.shutterY - 0.86) / 0.07 : 1
        shutter.position.y = parts?.shutterY ?? (variant === 'shutter' ? 1.08 : 0.93)
        // An ID-only regression. All other material parameters stay identical.
        teal.userData.gBufferData = {materialId: variant === 'id' ? 20 : 2}
    }
}
