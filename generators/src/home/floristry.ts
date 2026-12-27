import type {Home, Kit} from './types.js'
// Record growing points in the facade's local frame. Leaves and flowers
// are then emitted into the existing shared vegetation buffers.
export function windowGarden(k:Kit, p:Home, x:number, y:number, z:number, width:number, hang = false){
    if (k.preview || !p.garden || width < .36) return
    const {box, rod, mark} = k
    const wood = p.style === 1 ? 'oak' : p.style === 2 ? 'iron' : p.style === 3 ? 'joinery' : 'pearl'
    box(wood, x, y, z, width, .183, .237)
    box('hedge', x, y + .094, z, width - .04, .021, .193)
    for (const s of [-1, 1]){
        box(wood, x, y + s * .087, z - .116, width + .023, .032, .043)
        box(wood, x + s * width * .364, y - .13, z + .038, .049, .124, .266)
    }
    if (p.style === 2){
        const n = Math.ceil(width / .093)
        for (let j = 0;j <= n;j++)rod('iron', [x + width * (j / n - .5), y - .109, z - .156], [x + width * (j / n - .5), y + .18, z - .156], .012)
    }
    const n = Math.ceil(width / .24)
    for (let i = 0;i < n;i++)mark(x + ((i + .5) / n - .5) * width, y + .141, z - .065, hang ? 1 : 0)
}
export function lantern(k:Kit, x:number, y:number, z:number){
    if (k.preview) return
    const {rod, box, cone, ball} = k
    box('iron', x, y + .074, z, .075, .199, .386)
    ball('warm', x, y, z - .204, .087, .167, .087)
    for (let j = 0;j < 4;j++){
        const dx = x + .069 * Math.sin(j * 1.57), dz = z - .204 + .069 * Math.cos(j * 1.57)
        rod('iron', [dx, y - .15, dz], [dx, y + .134, dz], .011)
    }
    cone('brass', x, y + .176, z - .204, .134, .14)
    box('iron', x, y - .138, z - .204, .173, .035, .145)
}
