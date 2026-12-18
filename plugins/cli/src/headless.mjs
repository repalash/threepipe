/**
 * A ThreeViewer without a renderer, for what needs no pixels: info, convert, scene scripts.
 */

let _class = null;

/**
 * DummyRenderManager: threepipe's own BaseRenderManager that draws nothing. Pass it as `rmClass` to a ThreeViewer.
 * It extends the base class of the real render managers, so it has every method the viewer calls.
 * @param {typeof import('threepipe')} threepipe the threepipe module the viewer comes from
 */
export function getDummyRenderManager({ BaseRenderManager }) {
  if (_class) return _class;

  _class = class DummyRenderManager extends BaseRenderManager {
    isWebGL2 = false;
    defaultRenderToScreen = false;
    screenPass = { material: null, clipBackground: false };
    _loop = null;

    constructor(options) {
      super(options);
      this._renderer = { domElement: options.canvas, isWebGPURenderer: true, hasFeature: () => false }; // what loaders ask for: HDR as half float, KTX2 as RGBA
      const { setInterval } = globalThis.__exitTrackerOriginals ?? globalThis; // not a timer of the user's script
      this._loop = setInterval(() => this.animationLoop(performance.now()), 16);
      this._loop.unref();
    }

    get renderer() { return this._renderer; }
    get webglRenderer() { return undefined; }
    get needsRender() { return false; }
    render() {}
    resetShadows() {}
    refreshPasses() {}
    _setRendererSize() {}

    dispose(clear) {
      (globalThis.__exitTrackerOriginals ?? globalThis).clearInterval(this._loop);
      super.dispose(clear);
    }
  };
  return _class;
}
