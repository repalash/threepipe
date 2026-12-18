/**
 * @threepipe/cli for use from code. The command is main.mjs; the scene helpers are in helpers.mjs (@threepipe/cli/helpers).
 */

export { applyPolyfills, HTMLElement, HTMLCanvasElement, HTMLImageElement, HTMLDocument } from './polyfill.mjs';
export { loadWebGPU, readCanvas, encodeImage, WEBGPU_PACKAGES, DEFAULT_WEBGPU_PACKAGE } from './webgpu.mjs';
export { getDummyRenderManager } from './headless.mjs';
export { encodeForTerminal, detectProtocol } from './terminal.mjs';
export { configureSandbox, isAllowed, checkAccess } from './sandbox.mjs';
