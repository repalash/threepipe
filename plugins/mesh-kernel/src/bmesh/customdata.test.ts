import {describe, expect, it} from 'vitest'
import {BMesh} from './BMesh'
import {getValue, setValue} from './customdata'

describe('custom data blocks hold each layer default until written', () => {
    it('writing one layer leaves an unwritten byte colour at its default, white', () => {
        const bm = new BMesh()
        const color = bm.vdata.add('color', 'byteColor')
        const weight = bm.vdata.add('weight', 'float')
        const v = bm.vertCreate(0, 0, 0)
        expect(getValue(v, color)).toEqual([255, 255, 255, 255])
        setValue(v, bm.vdata, weight, [0.5])
        expect(getValue(v, color)).toEqual([255, 255, 255, 255])
        expect(getValue(v, weight)).toEqual([0.5])
    })

    it('a block grown for a layer added later fills the new slots with that layer default', () => {
        const bm = new BMesh()
        const id = bm.vdata.add('id', 'int32')
        const v = bm.vertCreate(0, 0, 0)
        setValue(v, bm.vdata, id, [7])
        const color = bm.vdata.add('color', 'byteColor')
        const flag = bm.vdata.add('flag', 'int32')
        setValue(v, bm.vdata, flag, [1])
        expect(getValue(v, color)).toEqual([255, 255, 255, 255])
        expect(getValue(v, id)).toEqual([7])
    })
})
