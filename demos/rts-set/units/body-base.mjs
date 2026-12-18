// The body base kit: the segmented mannequin every unit is built on, in plain clothes (README.md).
import {body, finishUnit} from './body.mjs'
export default async s => {
    await body(s, 'body', {shirt: 'team', sleeves: 'skin', trousers: 'cloth', boots: 'leather', belt: 'leather', hair: 'bark'})
    await finishUnit(s)
}
