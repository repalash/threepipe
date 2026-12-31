import type {compareVisualViews, VisualFrame} from 'threepipe'

/** A single printable canvas. Read only the saved frames, never render the model again for a crop. */
export function drawSheet(canvas: HTMLCanvasElement, reference: Record<string, VisualFrame>, candidate: Record<string, VisualFrame>, report: ReturnType<typeof compareVisualViews>) {
    const row = 226
    canvas.width = 1500
    canvas.height = 60 + row * report.views.length
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#181e26'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const text = (s: string, x: number, y: number, color = '#bcc6d4') => {
        ctx.fillStyle = color
        ctx.fillText(s, x, y)
    }
    ctx.font = '600 17px system-ui'
    text('VIEW', 24, 36)
    text('REFERENCE', 158, 36)
    text('CANDIDATE', 450, 36)
    text('DIFFERENCE', 742, 36)
    text('DETAIL  /  BEFORE + AFTER', 1040, 36)
    const tile = document.createElement('canvas')
    for (const [index, view] of report.views.entries()) {
        const y = 56 + index * row, m = view.metrics
        const {width, height} = view
        tile.width = width
        tile.height = height
        const buffer = tile.getContext('2d')!
        const image = buffer.createImageData(width, height)
        const area = m.regions[0]
        const size = area ? Math.min(width, height, Math.max(40, area.width + 12, area.height + 12)) : 0
        const sx = area ? Math.max(0, Math.min(width - size, Math.round(area.x + (area.width - size) / 2))) : 0
        const sy = area ? Math.max(0, Math.min(height - size, Math.round(area.y + (area.height - size) / 2))) : 0
        ctx.fillStyle = '#303843'
        ctx.fillRect(20, y - 6, 1460, 1)
        ctx.font = '600 21px system-ui'
        text(view.name, 24, y + 39, '#ffffff')
        ctx.font = '600 17px system-ui'
        text(m.passed ? 'PASS' : 'FAIL', 24, y + 70, m.passed ? '#72e5c0' : '#ffb490')
        ctx.font = '16px system-ui'
        text('IoU ' + m.iou.toFixed(3), 24, y + 117)
        text((100 * m.changedFraction).toFixed(2) + '% Δ', 24, y + 143)
        text(m.changedPixels + ' px', 24, y + 169)
        const layers = [reference[view.name].data, candidate[view.name].data, view.heatmap]
        for (const [column, layer] of layers.entries()) {
            image.data.set(layer)
            buffer.putImageData(image, 0, 0)
            const x = 158 + column * 292
            ctx.drawImage(tile, x, y, 280, 210)
            if (!area) continue
            if (column < 2) {
                ctx.drawImage(tile, sx, sy, size, size, 1040 + column * 140, y, 134, 134)
            } else {
                ctx.strokeStyle = '#ffffff'
                ctx.strokeRect(x + sx * 280 / width, y + sy * 210 / height, size * 280 / width, size * 210 / height)
            }
        }
        if (!area) text('No changed pixels', 1040, y + 70)
        text('Colour   ' + m.colorPixels, 1040, y + 166)
        text('Depth   ' + m.depthPixels, 1040, y + 193)
        text('Normal   ' + m.normalPixels, 1248, y + 166)
        text('Material ID   ' + m.materialPixels, 1248, y + 193)
    }
}
