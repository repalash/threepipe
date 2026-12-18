/**
 * The browser APIs that three.js and threepipe use, for Node.js. One call, applyPolyfills(); polyfill-apply.mjs makes it
 * on import, before three.js is evaluated. WebGPU is separate and loaded on demand, see webgpu.mjs.
 *
 * Images are decoded with sharp, and 2D canvases are real ones (@napi-rs/canvas): canvas textures work, and so does
 * the GLB export, which draws its images to a canvas.
 */

/** The canvas package, loaded with the first 2D canvas. The browser page imports this file too: no static Node imports. */
let _canvas = null;
const canvasPackage = () => _canvas ??= process.getBuiltinModule('node:module').createRequire(import.meta.url)('@napi-rs/canvas');

// ─── DOM ────────────────────────────────────────────────────────────────────

class ClassList extends Set {
  add(...names) { for (const n of names) super.add(n); }
  remove(...names) { for (const n of names) super.delete(n); }
  contains(name) { return this.has(name); }
  toggle(name, force = !this.has(name)) { if (force) super.add(name); else super.delete(name); return force; }
}

class HTMLElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.id = '';
    this.classList = new ClassList();
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.parentElement = null;
    this._listenerMap = {};
    this._attributes = {};
  }

  appendChild(child) {
    child.remove?.();
    this.children.push(child);
    child.parentElement = this;
    return child;
  }
  append(...children) { for (const c of children) if (c instanceof HTMLElement) this.appendChild(c); }
  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index !== -1) { this.children.splice(index, 1); child.parentElement = null; }
    return child;
  }
  remove() { this.parentElement?.removeChild(this); }
  contains(other) { return other === this || this.children.some(c => c.contains(other)); }
  get parentNode() { return this.parentElement; }

  addEventListener(type, listener) { (this._listenerMap[type] ??= new Set()).add(listener); }
  removeEventListener(type, listener) { this._listenerMap[type]?.delete(listener); }
  dispatchEvent(event) {
    // `this` is the element, as in the DOM: three.js's ImageLoader reads the image from it
    for (const l of [...this._listenerMap[event.type] ?? []]) typeof l === 'function' ? l.call(this, event) : l.handleEvent(event);
    return true;
  }

  setAttribute(name, value) { this._attributes[name] = String(value); }
  getAttribute(name) { return this._attributes[name] ?? null; }
  removeAttribute(name) { delete this._attributes[name]; }
  get ownerDocument() { return globalThis.document; }
  getRootNode() { return globalThis.document; }

  // Layout: a px size from the style, else the parent's, else 800 x 600
  get clientWidth() { return px(this.style.width) ?? this.parentElement?.clientWidth ?? 800; }
  get clientHeight() { return px(this.style.height) ?? this.parentElement?.clientHeight ?? 600; }
  get offsetWidth() { return this.clientWidth; }
  get offsetHeight() { return this.clientHeight; }
  getBoundingClientRect() {
    const width = this.clientWidth, height = this.clientHeight;
    return { x: 0, y: 0, width, height, top: 0, left: 0, right: width, bottom: height };
  }
  setPointerCapture() {}
  releasePointerCapture() {}
  focus() {}
  blur() {}
}

const px = value => /^[\d.]+px$/.test(value) ? parseFloat(value) : undefined;

const MIME = { 'image/jpeg': 'jpeg', 'image/webp': 'webp' };

class HTMLCanvasElement extends HTMLElement {
  constructor() {
    super('canvas');
    this._width = 300;
    this._height = 150;
    this._native = null; // the @napi-rs/canvas behind a 2D context
    this._context = null;
  }

  get width() { return this._width; }
  set width(v) { this._width = Math.floor(v); if (this._native) this._native.width = this._width; }
  get height() { return this._height; }
  set height(v) { this._height = Math.floor(v); if (this._native) this._native.height = this._height; }

  getContext(type) {
    if (type === 'webgpu') return this._context ??= new GPUCanvasContext(this);
    if (type !== '2d') return null; // no WebGL in Node
    if (this._native) return this._context;
    const { createCanvas, ImageData } = canvasPackage();
    this._native = createCanvas(this.width, this.height);
    const context = this._native.getContext('2d');
    const put = context.putImageData; // it takes only its own ImageData
    context.putImageData = (pixels, ...args) => put.call(context, new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height), ...args);
    for (const name of ['drawImage', 'createPattern']) {
      const draw = context[name];
      context[name] = (image, ...args) => draw.call(context, nativeImage(image), ...args);
    }
    Object.defineProperty(context, 'canvas', { value: this });
    return this._context = context;
  }

  toDataURL(type = 'image/png', quality = 0.92) {
    if (!this._native) throw new Error('toDataURL needs a 2D canvas in Node. For a WebGPU canvas use toBlob().');
    return `data:${MIME[type] ? type : 'image/png'};base64,${this._encode2d(type, quality).toString('base64')}`;
  }
  toBlob(callback, type = 'image/png', quality = 0.92) {
    const mime = MIME[type] ? type : 'image/png';
    this._encode(mime, quality).then(data => callback(new Blob([data], { type: mime })), error => { console.error(error); callback(null); });
  }
  _encode2d(type, quality) {
    return MIME[type] ? this._native.encodeSync(MIME[type], Math.round(quality * 100)) : this._native.encodeSync('png');
  }
  async _encode(type, quality) {
    if (this._native) return this._encode2d(type, quality);
    const { readCanvas, encodeImage } = await import('./webgpu.mjs');
    return encodeImage(await readCanvas(this), { format: { 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type] ?? 'png', quality });
  }
}

/** What @napi-rs/canvas can draw, for one of our images, canvases or ImageData-like sources. */
function nativeImage(image) {
  if (image instanceof HTMLCanvasElement) { image.getContext('2d'); return image._native; }
  if (!image?.data) return image;
  if (image._drawable) return image._drawable;
  const { createCanvas, ImageData } = canvasPackage();
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  if (image instanceof HTMLImageElement) image._drawable = canvas;
  return canvas;
}

/** An image decoded by sharp. `data` holds its RGBA pixels, which is what a WebGPU texture is filled from. */
class HTMLImageElement extends HTMLElement {
  constructor(width = 0, height = 0) {
    super('img');
    Object.assign(this, { width, height, data: null, complete: false, onload: null, onerror: null });
    this._src = '';
  }
  get naturalWidth() { return this.width; }
  get naturalHeight() { return this.height; }
  get src() { return this._src; }
  set src(value) {
    this._src = value;
    this._drawable = null;
    this._decoded = this._decode(value).then(() => this._emit('load'), error => {
      // three.js passes on only the event, so the reason is told here
      console.warn(`Image not loaded: ${value.slice(0, 200)}: ${error.message}`);
      this._emit('error', { error });
    });
  }
  async decode() { await this._decoded; }

  _emit(type, values) {
    this.complete = true;
    const event = Object.assign(new Event(type), values);
    this['on' + type]?.(event);
    this.dispatchEvent(event);
  }

  async _decode(url) {
    const { default: sharp } = await import('sharp');
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).autoOrient().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    this.width = info.width;
    this.height = info.height;
    this.data = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  }
}

class HTMLDocument extends HTMLElement {
  constructor() {
    super('#document');
    this.documentElement = this.appendChild(new HTMLElement('html'));
    this.head = this.documentElement.appendChild(new HTMLElement('head'));
    this.body = this.documentElement.appendChild(new HTMLElement('body'));
    this.hidden = false;
    this.visibilityState = 'visible';
  }
  createElement(tagName) {
    const tag = tagName.toLowerCase();
    return tag === 'canvas' ? new HTMLCanvasElement() : tag === 'img' ? new HTMLImageElement() : new HTMLElement(tag);
  }
  createElementNS(_namespace, tagName) { return this.createElement(tagName); }
  _find(match, from = this) {
    for (const child of from.children) {
      const found = match(child) ? child : this._find(match, child);
      if (found) return found;
    }
    return null;
  }
  getElementById(id) { return this._find(e => e.id === id); }
  querySelector(selector) {
    const name = selector.slice(1);
    if (selector[0] === '#') return this.getElementById(name);
    if (selector[0] === '.') return this._find(e => e.classList.contains(name));
    return this._find(e => e.tagName === selector.toUpperCase());
  }
}

/** The 'webgpu' context of a canvas without a screen. Its texture stays until the next frame's, so it can be read. */
class GPUCanvasContext {
  constructor(canvas) { this.canvas = canvas; this.device = null; this._texture = null; }
  configure({ device, format, usage, alphaMode = 'opaque', viewFormats = [] }) {
    Object.assign(this, { device, format, alphaMode, viewFormats });
    this._usage = (usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC;
    this._release();
  }
  getConfiguration() { return this.device ? { device: this.device, format: this.format, usage: this._usage, alphaMode: this.alphaMode, viewFormats: this.viewFormats } : null; }
  getCurrentTexture() {
    const { width, height } = this.canvas;
    if (this._texture?.width !== width || this._texture?.height !== height) {
      this._release();
      this._texture = this.device.createTexture({ size: [width, height], format: this.format, usage: this._usage, viewFormats: this.viewFormats });
    }
    return this._texture;
  }
  unconfigure() { this._release(); this.device = null; }
  _release() { this._texture?.destroy(); this._texture = null; }
}

// ─── Network and files ──────────────────────────────────────────────────────

const isPath = url => !/^[a-z][\w+.-]*:/i.test(url);

/** fetch and Request that also take file paths and file: URLs, read through the sandbox. */
function installFetch() {
  const { fetch, Request } = globalThis;
  const toUrl = path => new URL(path, `file://${process.cwd()}/`).href;

  globalThis.Request = class extends Request {
    constructor(input, init) { super(typeof input === 'string' && isPath(input) ? toUrl(input) : input, init); }
  };
  globalThis.fetch = async (input, init) => {
    let url = typeof input === 'string' ? input : input.url ?? String(input);
    if (isPath(url)) url = toUrl(url);
    if (!url.startsWith('file:')) return fetch(input, init);
    const { readFile } = await import('./sandbox.mjs');
    const { fileURLToPath } = await import('node:url');
    try { return new Response(await readFile(fileURLToPath(url))); } catch (error) {
      if (error.code === 'ENOENT') return new Response(null, { status: 404, statusText: `File not found: ${error.path}` });
      throw error;
    }
  };
}

/** A classic Worker from a blob: or data: URL, in a Node thread: for the Draco and KTX2 decoders of three.js. */
class Worker extends EventTarget {
  onmessage = null; onerror = null;
  _queue = [];
  constructor(url) {
    super();
    fetch(String(url)).then(r => r.text()).then(code => {
      if (!this._queue) return; // terminated
      const { Worker: Thread } = process.getBuiltinModule('node:worker_threads');
      this._thread = new Thread(WORKER_PRELUDE + code, { eval: true, execArgv: [] });
      this._thread.on('message', data => this._emit(new MessageEvent('message', { data })));
      this._thread.on('error', error => this._emit(Object.assign(new Event('error'), { error, message: error.message })));
      this._thread.unref(); // loaders keep their workers; they must not keep Node running
      for (const args of this._queue.splice(0)) this._thread.postMessage(...args);
    }).catch(error => this._emit(Object.assign(new Event('error'), { error, message: error.message })));
  }
  postMessage(message, transfer) {
    const args = [message, Array.isArray(transfer) ? transfer : transfer?.transfer];
    if (this._thread) this._thread.postMessage(...args);
    else this._queue?.push(args);
  }
  terminate() { this._queue = null; this._thread?.terminate(); }
  _emit(event) { this['on' + event.type]?.(event); this.dispatchEvent(event); }
}

const WORKER_PRELUDE = `globalThis.self = globalThis; {
  const { parentPort } = require('node:worker_threads'), listeners = new Set();
  globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, Array.isArray(transfer) ? transfer : transfer?.transfer);
  globalThis.close = () => parentPort.close();
  globalThis.addEventListener = (type, listener) => { if (type === 'message') listeners.add(listener); };
  globalThis.removeEventListener = (type, listener) => listeners.delete(listener);
  parentPort.on('message', data => { const event = { type: 'message', data }; globalThis.onmessage?.(event); for (const l of listeners) l(event); });
}
`;

class FileReader extends EventTarget {
  result = null; onload = null; onloadend = null; onerror = null;
  readAsArrayBuffer(blob) { this._read(blob.arrayBuffer()); }
  readAsText(blob) { this._read(blob.text()); }
  readAsDataURL(blob) { this._read(blob.arrayBuffer().then(b => `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(b).toString('base64')}`)); }
  _read(promise) {
    promise.then(result => { this.result = result; this._emit('load'); }, error => { this.error = error; this._emit('error'); }).then(() => this._emit('loadend'));
  }
  _emit(type) {
    const event = new Event(type);
    this['on' + type]?.({ type, target: this });
    this.dispatchEvent(event);
  }
}

// ─── applyPolyfills ─────────────────────────────────────────────────────────

let _applied = false;

/** Add the browser APIs to globalThis. Does nothing in a browser, and only once. */
export function applyPolyfills() {
  if (_applied || globalThis.__browser) return;
  _applied = true;

  installFetch();

  const missing = {
    self: globalThis,
    window: globalThis,
    document: new HTMLDocument(),
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 600,
    HTMLElement, HTMLCanvasElement, HTMLImageElement, HTMLDocument, FileReader, Worker,
    Image: HTMLImageElement,
    HTMLVideoElement: class HTMLVideoElement extends HTMLElement {},
    ImageData: class ImageData {
      constructor(a, b, c) {
        if (typeof a === 'number') [this.width, this.height, this.data] = [a, b, new Uint8ClampedArray(a * b * 4)];
        else [this.data, this.width, this.height] = [a, b, c ?? a.length / 4 / b];
        this.colorSpace = 'srgb';
      }
    },
    ProgressEvent: class ProgressEvent extends Event {
      constructor(type, values) { super(type); Object.assign(this, values); }
    },
    getComputedStyle: element => ({ ...element.style, getPropertyValue: name => element.style?.[name] ?? '' }),
    addEventListener() {},
    removeEventListener() {},
    location: { href: 'http://localhost/', origin: 'http://localhost', protocol: 'http:', host: 'localhost', hostname: 'localhost', port: '', pathname: '/', search: '', hash: '' },
    // frames don't keep Node running, as in a page they don't keep it open (exit-tracker.mjs)
    requestAnimationFrame(callback) {
      const timer = (globalThis.__exitTrackerOriginals ?? globalThis).setTimeout(() => callback(performance.now()), 16);
      timer.unref();
      return timer;
    },
    cancelAnimationFrame: timer => (globalThis.__exitTrackerOriginals ?? globalThis).clearTimeout(timer),
  };
  for (const [name, value] of Object.entries(missing))
    if (globalThis[name] === undefined) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}

export { HTMLElement, HTMLCanvasElement, HTMLImageElement, HTMLDocument };
