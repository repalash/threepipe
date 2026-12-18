// A plain three.js project (only `three` and `@types/three`, no threepipe) using `@threepipe/vehicle-damage`'s core and
// its `/three` entry. Type-checked by scripts/check-consumer-types.mjs (`npm run test:types`) with skipLibCheck off,
// against the oldest and a current @types/three, so their declarations must not reach threepipe or newer three types.
import {buildBodyLattice, DamageLattice, STAND_IN_BODY} from '@threepipe/vehicle-damage'
import {computeVertexNormalsFast, DamageDeformer, DamageXray} from '@threepipe/vehicle-damage/three'
import {BoxGeometry, Mesh, MeshStandardMaterial, Scene} from 'three'

const {lattice} = buildBodyLattice(STAND_IN_BODY)
const damage = new DamageLattice(lattice)
const car = new Mesh(new BoxGeometry(1.8, 1.4, 4.2), new MeshStandardMaterial())
const deformer = new DamageDeformer(damage)
deformer.addMesh(car)
const changed = deformer.update(damage, 1)
computeVertexNormalsFast(car.geometry)
const scene = new Scene()
console.log(changed, scene.children.length, DamageXray.name)
