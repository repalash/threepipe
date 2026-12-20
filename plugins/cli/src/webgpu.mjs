/**
 * WebGPU in Node.js: the one place that knows which npm package provides it.
 *
 * Packages (--webgpu <package>, or THREEPIPE_WEBGPU):
 *   @drawcall/webgpu  the default. Uses the GPU, and brings its own CPU renderer for machines without one.
 *   webgpu            Dawn's own package. Needs a GPU driver (on Linux: Vulkan).
 *
 * Nothing is loaded until loadWebGPU() is called.
 */

import { requireOptional } from './optional.mjs';

export const WEBGPU_PACKAGES = {
  '@drawcall/webgpu': async () => {
    await requireOptional('@drawcall/webgpu'); // sets navigator.gpu and the WebGPU constants on import
    // It also adds createImageBitmap, for Blobs only. Without it three.js loads images as HTMLImageElement (polyfill.mjs),
    // the same way with every package, and the GLB export can read them back.
    delete globalThis.createImageBitmap;
    return globalThis.navigator.gpu;
  },
  webgpu: async () => {
    const { create, globals } = await requireOptional('webgpu');
    Object.assign(globalThis, globals);
    acceptImages(globals.GPUQueue.prototype);
    const gpu = create([]);
    Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });
    return gpu;
  },
};

export const DEFAULT_WEBGPU_PACKAGE = '@drawcall/webgpu';

let _loading = null;

/**
 * Load WebGPU and set navigator.gpu. Call it before a WebGPURenderer is made. Loads once.
 * Throws when there is no adapter: three.js would quietly go on with WebGL, which doesn't exist here.
 * @param {string} [name] a key of WEBGPU_PACKAGES
 * @returns {Promise<{gpu: GPU, adapter: string}>}
 */
export function loadWebGPU(name) {
  return _loading ??= load(name || globalThis.__cliConfig?.webgpu || process.env.THREEPIPE_WEBGPU || DEFAULT_WEBGPU_PACKAGE);
}

async function load(name) {
  if (!WEBGPU_PACKAGES[name]) throw new Error(`Unknown WebGPU package: ${name}. Use one of: ${Object.keys(WEBGPU_PACKAGES).join(', ')}`);
  const gpu = await WEBGPU_PACKAGES[name]();
  const adapter = await gpu.requestAdapter();
  if (!adapter) throw new Error(`No GPU adapter found with ${name}.${name === 'webgpu' ? ' It needs a GPU driver (on Linux: Vulkan); --webgpu @drawcall/webgpu also renders on the CPU.' : ''}`);
  const { vendor, device, description } = adapter.info ?? {};
  return { gpu, adapter: device || description || vendor || 'unknown adapter' };
}

/** Dawn has no image sources in Node: write the pixels of images and 2D canvases (polyfill.mjs) to the texture. */
function acceptImages(queue) {
  const copy = queue.copyExternalImageToTexture;
  queue.copyExternalImageToTexture = function (source, destination, size) {
    const image = source.source;
    const pixels = typeof image?.getContext === 'function' ? image.getContext('2d').getImageData(0, 0, image.width, image.height) : image;
    if (!pixels?.data) return copy.call(this, source, destination, size);
    const { width, height } = pixels, row = width * 4;
    const data = new Uint8Array(pixels.data.buffer, pixels.data.byteOffset, pixels.data.byteLength).slice();
    if (source.flipY) for (let y = 0; y < height; y++) data.set(new Uint8Array(pixels.data.buffer, pixels.data.byteOffset + y * row, row), (height - 1 - y) * row);
    if (destination.premultipliedAlpha) for (let i = 0; i < data.length; i += 4) for (let c = i; c < i + 3; c++) data[c] = Math.round(data[c] * data[i + 3] / 255);
    this.writeTexture(
      { texture: destination.texture, mipLevel: destination.mipLevel ?? 0, origin: destination.origin ?? {} }, data,
      { bytesPerRow: row, rowsPerImage: height },
      { width: size.width ?? size[0], height: size.height ?? size[1] ?? 1, depthOrArrayLayers: 1 });
  };
}

/**
 * Read a canvas that a WebGPURenderer has drawn to, as straight-alpha RGBA rows from the top.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<{data: Uint8Array, width: number, height: number}>}
 */
export async function readCanvas(canvas) {
  const context = canvas.getContext('webgpu');
  if (!context?.device) throw new Error('This canvas has no WebGPU frame. Render with a WebGPURenderer first.');
  const texture = context.getCurrentTexture(), { width, height } = texture, device = context.device;
  const row = width * 4, stride = Math.ceil(row / 256) * 256; // WebGPU copies rows in multiples of 256 bytes
  const buffer = device.createBuffer({ size: stride * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [width, height]);
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const mapped = new Uint8Array(buffer.getMappedRange()), data = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) data.set(mapped.subarray(y * stride, y * stride + row), y * row);
  buffer.destroy();
  const bgra = texture.format.startsWith('bgra'), premultiplied = context.alphaMode === 'premultiplied';
  for (let i = 0; i < data.length; i += 4) {
    if (bgra) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; }
    const a = data[i + 3];
    if (premultiplied && a && a < 255) for (let c = i; c < i + 3; c++) data[c] = Math.min(255, Math.round(data[c] * 255 / a));
  }
  return { data, width, height };
}

/** Encode RGBA pixels with sharp. @param {'png'|'jpg'|'webp'} format */
export async function encodeImage({ data, width, height }, { format = 'png', quality = 0.95, scale = 1, background } = {}) {
  const { default: sharp } = await requireOptional('sharp');
  let image = sharp(data, { raw: { width, height, channels: 4 } });
  if (scale !== 1) image = image.resize(Math.round(width * scale), Math.round(height * scale), { kernel: 'lanczos3' });
  if (background || format === 'jpg') image = image.flatten({ background: background ?? '#000' });
  if (format === 'jpg') return image.jpeg({ quality: Math.round(quality * 100) }).toBuffer();
  return (format === 'webp' ? image.webp({ quality: Math.round(quality * 100) }) : image.png()).toBuffer();
}
