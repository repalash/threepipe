import type {Texture} from 'threepipe'

/** All that shows a texture in another way: its picture, and how it lies on a mesh. To know when to draw something again */
export function textureState(t?: Texture | null): unknown[] {
    if (!t?.isTexture) return [t]
    return [t, t.version, t.channel, ...t.matrixAutoUpdate ? [t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation, t.center.x, t.center.y] : t.matrix.elements]
}
