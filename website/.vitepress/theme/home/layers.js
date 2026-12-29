// SSR is evaluated inline. Isolate each effect using matched exposures of
// the same camera pose, without changing the viewer's render graph or adding
// persistent targets. The two difference images include tonemapping.
export async function captureLayers(canvas, overscan, render) {
    // the stage's part of the canvas
    const sourceWidth = Math.round(canvas.width / (1 + overscan.left + overscan.right))
    const width = Math.min(sourceWidth, 840)
    const height = Math.round(width * canvas.height / sourceWidth)
    const images = []
    for (const [bounce, reflections] of [[false, false], [true, false], [true, true]]) {
        await render({bounce, reflections, occlusion: true, split: 0})
        const image = document.createElement('canvas')
        image.width = width
        image.height = height
        const ctx = image.getContext('2d', {willReadFrequently: true})
        ctx.fillStyle = '#101012'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(canvas, Math.round(sourceWidth * overscan.left), 0, sourceWidth, canvas.height, 0, 0, width, height)
        images.push(ctx.getImageData(0, 0, width, height))
    }
    // Absolute differences show both brightening and darkening. Amplify
    // for legibility. The live canvas is restored separately.
    const result = images.map((image, i) => {
        const layer = document.createElement('canvas')
        layer.width = width
        layer.height = height
        const ctx = layer.getContext('2d')
        if (i === 1 || i === 2) {
            const pixels = ctx.createImageData(width, height)
            const before = images[i - 1].data
            for (let j = 0; j < before.length; j++) {
                pixels.data[j] = j % 4 === 3 ? 255 : Math.abs(image.data[j] - before[j]) * 6
            }
            ctx.putImageData(pixels, 0, 0)
        } else ctx.putImageData(image, 0, 0)
        return layer.toDataURL('image/webp', 0.92)
    })
    return result
}
