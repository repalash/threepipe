// The scene of the demo, run by before.html and after.html: each page's import map decides which threepipe it gets.
// Keep it to what shows the change. Plain JavaScript, no build step.
import {LoadingScreenPlugin, ThreeViewer} from 'threepipe'

// window.viewer: to check the demo with a script (Playwright), as the What to test steps
const viewer = window.viewer = new ThreeViewer({
    canvas: document.getElementById('canvas'),
    msaa: true,
    plugins: [LoadingScreenPlugin],
})
console.log('threepipe', ThreeViewer.VERSION)

await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
await viewer.load('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
    autoCenter: true,
    autoScale: true,
})
