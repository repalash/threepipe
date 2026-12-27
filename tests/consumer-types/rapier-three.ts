// A plain three.js project (only `three`, `@types/three` and Rapier, no threepipe) using `@threepipe/rapier`'s main entry.
// Type-checked by scripts/check-consumer-types.mjs (`npm run test:types`) with skipLibCheck off, against the oldest
// and a current @types/three, so its declarations must not reach threepipe or three types newer than the entry supports.
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics, objectColliderDesc, createFixedColliders} from '@threepipe/rapier'
import {BoxGeometry, Mesh, MeshStandardMaterial, Scene} from 'three'

await RAPIER.init()
const physics = new RapierPhysics(RAPIER)
const scene = new Scene()
const ground = new Mesh(new BoxGeometry(10, 1, 10), new MeshStandardMaterial())
scene.add(ground)
const level = createFixedColliders(physics, scene)
const box = new Mesh(new BoxGeometry(1, 1, 1))
box.position.y = 3
scene.add(box)
const body = physics.createBody({type: 'dynamic', position: {x: 0, y: 3, z: 0}})
const desc = objectColliderDesc(RAPIER, box, 'auto')
if (desc) physics.world.createCollider(desc, body)
physics.bind(box, body)
const {steps} = physics.advance(1 / 60)
console.log(steps, level.colliders.length, physics.onImpact)
