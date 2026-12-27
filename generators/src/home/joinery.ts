import type {Home, Kit} from './types.js'
// An island with drawers, a brass mixer tap, sink, hob, porcelain and fruit.
export function kitchen(k:Kit, p:Home, width:number) {
    const {box, pad, ball, rod, hoop, urn} = k
    const n = Math.max(2, Math.round(width / .53))
    const front = p.style === 2 ? 'velvet' : p.style === 4 ? 'lampwood' : 'joinery'
    box('iron', 0, .077, 0, width - .15, .152, .52)
    pad(front, 0, .494, 0, width, .779, .64)
    for (let j = 0;j < n;j++){
        const x = width * ((j + .5) / n - .5)
        for (const [h, y] of [[.455, .37], [.239, .734]]){
            pad(front, x, y, -.334, width / n - .018, h, .053)
            box('brass', x, y + .073, -.38, .144, .014, .027)
        }
    }
    pad('chalk', 0, .91, 0, width + .084, .083, .722)
    const basin = width * .274
    pad('silver', basin, .956, 0, .584, .034, .38)
    pad('graphite', basin, .966, 0, .484, .022, .29)
    rod('brass', [basin, .963, .215], [basin, 1.284, .215], .022)
    rod('brass', [basin, 1.284, .215], [basin, 1.284, 0], .023)
    rod('brass', [basin, 1.284, 0], [basin, 1.191, 0], .022)
    box('iron', -basin, .965, 0, .53, .038, .41)
    for (const s of [-1, 1])hoop('silver', -basin + s * .124, .993, 0, .091)
    urn('slip', 0, .959, 0, .163, .111)
    for (let i = 0;i < 7;i++)ball(i % 2 ? '#e9a435' : '#98a761', .091 * Math.sin(i), 1.08 + i * .007, .091 * Math.cos(i), .056)
}
