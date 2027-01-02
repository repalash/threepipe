import * as T from 'threepipe'

// Where in a pixel each picture is taken: the Halton sequence, in bases 2 and 3
const halton = (i, base) => {
    let value = 0
    for (let part = 1 / base; i; part /= base, i = Math.floor(i / base)) value += part * (i % base)
    return value
}
// Pictures, and the seconds within which there are more than the least: a slow device gets fewer
const LEAST = 4,
    MOST = 16,
    SECONDS = 12
const shader = (uniforms, body, more) =>
    new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {image: {value: null}, ...uniforms},
        vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `uniform sampler2D image;uniform float count;varying vec2 at;void main(){vec3 c=max(vec3(0.),texture2D(image,at).rgb);${body}}`,
        ...more,
    })

/**
 * The subject with its shadow and no backdrop, from the photo on white and the photo on black: what differs is what
 * shows through.
 * In screen values, as browsers and picture editors blend.
 */
export function cutOut(onWhite, onBlack) {
    const {width, height} = onWhite,
        pixels = c => c.getContext('2d').getImageData(0, 0, width, height),
        white = pixels(onWhite).data,
        out = pixels(onBlack),
        {data} = out
    for (let i = 0; i < data.length; i += 4) {
        // A PNG lets every colour through alike, and amber glass lets red through and no blue. By the colour that gets through least,
        // the picture on white is the photo on white to the pixel: the glass is less clear, and has its colour
        const through = Math.max(0, Math.min(white[i] - data[i], white[i + 1] - data[i + 1], white[i + 2] - data[i + 2])) / 255,
            alpha = 1 - through
        for (let k = i; k < i + 3; k++) data[k] = alpha ? Math.min(255, Math.max(0, (white[k] - 255 * through) / alpha)) : 0
        data[i + 3] = 255 * alpha
    }
    onBlack.getContext('2d').putImageData(out, 0, 0)
    return onBlack
}

/**
 * The photo for a file: the average of pictures taken a part of a pixel apart. What changes within a pixel, like the edges in cut glass,
 * comes out as a smooth line and not as dots. `paint` draws one picture on the renderer's canvas; the average is on it in the end.
 * Gives how many it took, for another one that has to match (`count`).
 */
export async function smoothPhoto(renderer, camera, width, height, paint, {step, stale, count: wanted} = {}) {
    const shot = new T.FramebufferTexture(width, height),
        sum = new T.WebGLRenderTarget(width, height, {type: T.HalfFloatType, depthBuffer: false})
    // added as light and not as screen values, or a bright line beside a dark one comes out too dark
    const add = new T.FullScreenQuad(
        shader({}, 'gl_FragColor=vec4(pow(c,vec3(2.2)),1.);', {
            blending: T.CustomBlending,
            blendSrc: T.OneFactor,
            blendDst: T.OneFactor,
        })
    )
    const show = new T.FullScreenQuad(shader({count: {value: 1}}, 'gl_FragColor=vec4(pow(c/count,vec3(1./2.2)),1.);'))
    add.material.uniforms.image.value = shot
    show.material.uniforms.image.value = sum.texture
    const clears = renderer.autoClear,
        begun = performance.now(),
        pixel = new Uint16Array(4)
    let count = wanted ?? MOST
    try {
        for (let i = 0; i < count && !stale?.(); i++) {
            camera.setViewOffset(width, height, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, width, height)
            paint()
            camera.clearViewOffset() // between the passes, others draw with this camera too
            renderer.copyFramebufferToTexture(shot)
            renderer.setRenderTarget(sum)
            renderer.autoClear = !i
            add.render(renderer)
            renderer.autoClear = clears
            renderer.setRenderTarget(null)
            renderer.readRenderTargetPixels(sum, 0, 0, 1, 1, pixel) // waits for the GPU, so the time is the real one
            const each = (performance.now() - begun) / (i + 1)
            count = wanted ?? T.MathUtils.clamp(Math.floor((SECONDS * 1000) / each), Math.max(LEAST, i + 1), MOST)
            step?.((i + 1) / count)
            if (!document.hidden) await new Promise(resolve => requestAnimationFrame(resolve))
        }
        if (stale?.()) return count // what is on the canvas by now is newer
        show.material.uniforms.count.value = count
        show.render(renderer)
        return count
    } finally {
        camera.clearViewOffset()
        renderer.autoClear = clears
        renderer.setRenderTarget(null)
        for (const it of [shot, sum, add.material, show.material, add, show]) it.dispose()
    }
}
