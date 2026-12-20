import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium as playwright } from 'playwright';
import sharp from 'sharp';
import { hasOwnLook, unsupported } from '../src/look.mjs';
import { fixture, makeProject, run, SRC } from './utils.mjs';

let dir;
beforeAll(() => { dir = makeProject(); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const ok = result => { expect(result.stderr + result.stdout, 'output').toBeTruthy(); expect(result.code, result.stderr).toBe(0); return result; };
/** Share of the pixels that the model covers, in a part of an image with a transparent background */
const covered = async (path, area) => {
  let image = sharp(join(dir, path)).ensureAlpha();
  if (area) image = image.extract(area);
  const data = await image.raw().toBuffer();
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 128) n++;
  return n / (data.length / 4);
};

describe('models', () => {
  test('--info --json prints only the stats', async () => {
    const stats = JSON.parse(ok(await run(dir, fixture('cube.gltf'), '--info', '--json')).stdout);
    expect(stats).toMatchObject({ meshCount: 1, triangleCount: 12 });
  });

  test('-o converts OBJ to GLB', async () => {
    ok(await run(dir, fixture('cube.obj'), '-o', 'cube.glb'));
    expect(readFileSync(join(dir, 'cube.glb')).subarray(0, 4).toString()).toBe('glTF');
    expect(JSON.parse(ok(await run(dir, 'cube.glb', '--info', '--json')).stdout).triangleCount).toBe(12);
  });

  test('a missing file is an error', async () => {
    const { code, stderr } = await run(dir, 'nope.glb', '--info');
    expect(code).toBe(1);
    expect(stderr).toContain('File not found');
  });
});

describe('rendering in Node', () => {
  const inNode = ['--renderer', 'webgpu', '--transparent'];

  test('--snapshot --json', async () => {
    const result = JSON.parse(ok(await run(dir, fixture('cube.gltf'), '--snapshot', 'cube.png', '-W', '160', '-H', '120', '--env-map', 'env.hdr', ...inNode, '--json')).stdout);
    expect(result.renders).toEqual([{ path: 'cube.png', width: 160, height: 120, bytes: expect.any(Number) }]);
    const share = await covered('cube.png');
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.9);
  });

  test('--sheet draws the model in every view', async () => {
    ok(await run(dir, fixture('cube.gltf'), '--sheet', 'sheet.png', '-W', '80', '-H', '80', '--env-map', 'env.hdr', ...inNode));
    expect(await sharp(join(dir, 'sheet.png')).metadata()).toMatchObject({ width: 240, height: 160 });
    for (let i = 0; i < 6; i++)
      expect(await covered('sheet.png', { left: i % 3 * 80, top: Math.floor(i / 3) * 80, width: 80, height: 80 }), `view ${i}`).toBeGreaterThan(0.1);
  });

  test('a model of any size is framed, and STL loads', async () => {
    const corners = [[0, 0, 0], [3000, 0, 0], [0, 3000, 0], [0, 0, 3000]];
    const faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].map(f => `facet normal 0 0 0\nouter loop\n${f.map(i => `vertex ${corners[i].join(' ')}`).join('\n')}\nendloop\nendfacet`);
    writeFileSync(join(dir, 'big.stl'), `solid big\n${faces.join('\n')}\nendsolid big\n`);
    ok(await run(dir, 'big.stl', '--snapshot', 'big.png', '-W', '100', '-H', '100', '--env-map', 'env.hdr', ...inNode));
    const share = await covered('big.png');
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.6);
    expect(JSON.parse(ok(await run(dir, 'big.stl', '--info', '--json')).stdout).state).toMatchObject({ autoCentered: true, autoScaled: true });
  });

  test('a black model has a warning', async () => {
    const gltf = JSON.parse(readFileSync(fixture('cube.gltf'), 'utf8'));
    gltf.materials = gltf.materials.map(() => ({ pbrMetallicRoughness: { baseColorFactor: [0, 0, 0, 1] }, extensions: { KHR_materials_unlit: {} } }));
    gltf.extensionsUsed = ['KHR_materials_unlit'];
    delete gltf.extensions; // a viewer config
    writeFileSync(join(dir, 'black.gltf'), JSON.stringify(gltf));
    const { stdout } = ok(await run(dir, 'black.gltf', '--snapshot', 'black.png', '-W', '64', '-H', '64', '--env-map', 'env.hdr', ...inNode, '--json'));
    expect(JSON.parse(stdout).renders[0].warning).toContain('black');
  });

  test('the background is white, or the colour of --bg-color', async () => {
    for (const [args, colour] of [[[], [255, 255, 255, 255]], [['--bg-color', '#336699'], [51, 102, 153, 255]]]) {
      ok(await run(dir, fixture('cube.gltf'), '--snapshot', 'bg.png', '-W', '64', '-H', '64', '--env-map', 'env.hdr', '--renderer', 'webgpu', ...args));
      expect([...await sharp(join(dir, 'bg.png')).ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer()]).toEqual(colour);
    }
  });

  test('an image with nothing in view has a warning', async () => {
    const { stdout } = ok(await run(dir, fixture('cube.gltf'), '--snapshot', 'away.png', '-W', '64', '-H', '64', '--env-map', 'env.hdr', ...inNode,
      '--camera-position', '0,0,9', '--camera-target', '0,0,20', '--json'));
    expect(JSON.parse(stdout).renders[0].warning).toContain('flat colour');
  });

  test('--show without a terminal saves the image and prints its path', async () => {
    const { stdout } = ok(await run(dir, fixture('cube.gltf'), '--show', '-W', '64', '-H', '64', '--env-map', 'env.hdr', ...inNode));
    expect(stdout.trim()).toBe(join(dir, 'cube.png'));
  });

  test('textures survive a conversion', async () => {
    writeFileSync(join(dir, 'textured.mjs'), `
      import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
      import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
      import { writeFile } from '@threepipe/cli/helpers';
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 16;
      const context = canvas.getContext('2d'); context.fillStyle = '#f00'; context.fillRect(0, 0, 16, 16);
      const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace;
      await writeFile('red.glb', await new GLTFExporter().parseAsync(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map })), { binary: true }));`);
    ok(await run(dir, '-f', 'textured.mjs', '--renderer', 'none'));
    ok(await run(dir, 'red.glb', '-o', 'red2.glb', '--snapshot', 'red.png', '-W', '64', '-H', '64', '--env-map', 'env.hdr', ...inNode));
    const [r, g, b] = await sharp(join(dir, 'red.png')).extract({ left: 32, top: 32, width: 1, height: 1 }).raw().toBuffer();
    expect(r).toBeGreaterThan(60);
    expect(Math.max(g, b)).toBeLessThan(r / 2);
    expect(JSON.parse(ok(await run(dir, 'red2.glb', '--info', '--json')).stdout).textures[0]).toMatchObject({ width: 16, height: 16 });
  });
});

describe('scripts', () => {
  const code = `import { Scene, REVISION } from 'three'; import { BoxGeometry } from './local.mjs';
    console.log(new Scene().type, +REVISION >= 187, BoxGeometry.name, process.argv.length > 0);`;

  test('-e and -f run the same', async () => {
    writeFileSync(join(dir, 'local.mjs'), "export { BoxGeometry } from 'three'");
    writeFileSync(join(dir, 'script.mjs'), code);
    const e = ok(await run(dir, '-e', code, '--renderer', 'none')), f = ok(await run(dir, '-f', 'script.mjs', '--renderer', 'none'));
    expect(e.stdout).toBe('Scene true BoxGeometry true\n');
    expect(f.stdout).toBe(e.stdout);
  });

  test('a script draws with its own WebGPURenderer, and the process ends', async () => {
    const { stdout } = ok(await run(dir, '-e', `
      import * as THREE from 'three/webgpu';
      import { saveCanvas } from '@threepipe/cli/helpers';
      const renderer = new THREE.WebGPURenderer(); renderer.setSize(64, 64); await renderer.init();
      const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#0f0' })));
      const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10); camera.position.z = 2;
      renderer.render(scene, camera);
      await saveCanvas(renderer.domElement, 'own.png'); console.log(renderer.backend.isWebGPUBackend);`));
    expect(stdout).toBe('true\n');
    expect([...await sharp(join(dir, 'own.png')).extract({ left: 32, top: 32, width: 1, height: 1 }).removeAlpha().raw().toBuffer()]).toEqual([0, 255, 0]);
  });

  test("a project's own three is used for its scripts", async () => {
    const three = join(dir, 'other/node_modules/three');
    mkdirSync(three, { recursive: true });
    writeFileSync(join(three, 'package.json'), '{"name":"three","type":"module","exports":"./index.js"}');
    writeFileSync(join(three, 'index.js'), "export const REVISION = 'own'");
    expect(ok(await run(join(dir, 'other'), '-e', "import { REVISION } from 'three'; console.log(REVISION)", '--renderer', 'none')).stdout).toBe('own\n');
  });

  test('an error in a script is told with its place, and is the exit code', async () => {
    const { code: exit, stderr } = await run(dir, '-e', 'const a = 1;\nthrow new Error("broken " + a)', '--renderer', 'none');
    expect(exit).toBe(1);
    expect(stderr).toMatch(/broken 1[\s\S]*\[eval1\]\.mjs:2/);
    expect((await run(dir, '-e', 'process.exit(3)', '--renderer', 'none')).code).toBe(3);
  });

  test('--sandbox lets the CLI read only the files of the command', async () => {
    const read = "import { readFile } from '@threepipe/cli/helpers'; console.log((await readFile('env.hdr')).length > 0)";
    expect(ok(await run(dir, '-e', read, '--renderer', 'none')).stdout).toBe('true\n');
    expect((await run(dir, '-e', read, '--renderer', 'none', '--sandbox')).stderr).toContain('[sandbox] Read blocked');
  });
});

describe('looks of files', () => {
  test('a viewer config with an environment or an effect is a look, others are not', () => {
    expect(hasOwnLook(undefined)).toBe(false);
    expect(hasOwnLook({ plugins: [{ type: 'CameraViews' }], scene: { environment: null, backgroundColor: { isColor: true } } })).toBe(false);
    expect(hasOwnLook({ plugins: [], scene: { environment: { uuid: 'a', resource: 'textures' } } })).toBe(true);
    expect(hasOwnLook({ plugins: [{ type: 'Ground' }], scene: {} })).toBe(true); // legacy webgi
  });
});

describe('files of the old WebGi editor', () => {
  test('what threepipe has not is told, when the file uses it', () => {
    expect(unsupported({ plugins: [{ type: 'SSBevelPlugin', enabled: true, pass: { enabled: true } }, { type: 'Bloom' }] })).toEqual(['Screen space bevel']);
    // on in every file of the old editor, but off one level below, or with nothing set
    expect(unsupported({ plugins: [{ type: 'SSBevelPlugin', enabled: true, pass: { enabled: false } }, { type: 'LUTPlugin1', enabled: true, extension: { enabled: true } }, { type: 'Diamond' }] })).toEqual([]);
    expect(unsupported(undefined, ['WEBGI_materials_diamond', 'KHR_materials_ior'])).toEqual(['Diamond materials']);
  });

  const chromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  test.skipIf(!chromium || !existsSync(chromium))('--config applies a scene saved by WebGi 0.11', async () => {
    ok(await run(dir, fixture('cube.obj'), '--config', fixture('webgi-0.11.vjson'), '--snapshot', 'old.png', '-W', '64', '-H', '64', '--samples', '1'));
    const [r, g, b] = await sharp(join(dir, 'old.png')).removeAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    expect([r, g, b]).toEqual([77, 175, 255]); // its blue background
    writeFileSync(join(dir, 'early.vjson'), JSON.stringify({ ...JSON.parse(readFileSync(fixture('webgi-0.11.vjson'), 'utf8')), type: undefined }));
    const early = await run(dir, fixture('cube.obj'), '--config', 'early.vjson', '--snapshot', 'early.png', '-W', '64', '-H', '64', '--samples', '1');
    expect(early.code).toBe(1);
    expect(early.stderr).toContain('"type": "ViewerApp"');
  });
});

describe('browser renderer', () => {
  test('what the page loads has no static imports of Node modules or packages', () => {
    const seen = new Set(), visit = file => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, name] of readFileSync(join(SRC, file), 'utf8').matchAll(/^(?:import|export)\s(?:[^'"]*?from\s*)?['"]([^'"]+)['"]/gm)) {
        expect(name, `import in ${file}`).toMatch(/^\.\//);
        visit(name.slice(2));
      }
    };
    visit('helpers.mjs');
    expect(seen).toContain('polyfill.mjs');
  });

  const chromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  test.skipIf(!chromium || !existsSync(chromium))('--renderer browser renders and converts', async () => {
    ok(await run(dir, fixture('cube.gltf'), '--renderer', 'browser', '--snapshot', 'b.png', '-o', 'b.glb', '-W', '160', '-H', '120', '--samples', '2', '--env-map', 'env.hdr', '--transparent'));
    expect(await covered('b.png')).toBeGreaterThan(0.05);
    expect(readFileSync(join(dir, 'b.glb')).subarray(0, 4).toString()).toBe('glTF');
  });

  test.skipIf(!chromium || !existsSync(chromium))('a render is the studio: white, with shadows on a ground that flags and files take away', async () => {
    const size = ['-W', '128', '-H', '128', '--samples', '2', '--env-map', 'env.hdr'];
    /** Share of the pixels that differ between two images */
    const changed = async (...names) => {
      const [a, b] = await Promise.all(names.map(name => sharp(join(dir, name)).removeAlpha().raw().toBuffer()));
      return a.filter((v, i) => Math.abs(v - b[i]) > 8).length / a.length;
    };
    const { stdout, stderr } = ok(await run(dir, fixture('cube.obj'), '--snapshot', 'studio.png', '-o', 'out.glb', '--json', ...size));
    expect(stderr).not.toMatch(/browser error|could not be loaded/);
    expect(JSON.parse(stdout)).toMatchObject({ renderer: 'browser', output: { path: 'out.glb' } });
    expect([...await sharp(join(dir, 'studio.png')).removeAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer()]).toEqual([255, 255, 255]);

    ok(await run(dir, fixture('cube.obj'), '--snapshot', 'without.png', '--no-ground', ...size));
    expect(await changed('studio.png', 'without.png'), 'shadow and reflection').toBeGreaterThan(0.02);
    ok(await run(dir, fixture('cube.obj'), '--snapshot', 'plain.png', '--look', 'plain', ...size));
    expect(await changed('studio.png', 'plain.png'), 'plain').toBeGreaterThan(0.02);

    // converted in Node, so the model without the studio: the file gets the studio when it is rendered
    ok(await run(dir, 'out.glb', '--snapshot', 'again.png', ...size));
    expect(await changed('studio.png', 'again.png'), 'the converted file').toBeLessThan(0.02);
  });

  test.skipIf(!chromium || !existsSync(chromium))('--browser-url renders in a running browser, which runs on', async () => {
    const server = await playwright.launchServer({ executablePath: chromium, args: ['--enable-unsafe-swiftshader'] });
    try {
      for (const name of ['r1', 'r2']) {
        const { stdout } = ok(await run(dir, fixture('cube.gltf'), '--browser-url', server.wsEndpoint(), '--snapshot', `${name}.png`, '-o', `${name}.glb`, '-W', '64', '-H', '64', '--samples', '1', '--env-map', 'env.hdr', '--transparent', '--json'));
        expect(JSON.parse(stdout)).toMatchObject({ renderer: 'browser', gpu: expect.any(String), output: { path: `${name}.glb` } });
        expect(await covered(`${name}.png`)).toBeGreaterThan(0.05);
      }
    } finally { await server.close(); }
  });

  test.skipIf(!chromium || !existsSync(chromium))('a script has frames without the screen: in order, cancelled, and after an error', async () => {
    const { stdout } = ok(await run(dir, '-e', `
      const native = /native code/.test(Function.prototype.toString.call(requestAnimationFrame)), seen = [];
      const frame = () => new Promise(requestAnimationFrame);
      const cancelled = requestAnimationFrame(() => seen.push('cancelled'));
      requestAnimationFrame(() => cancelAnimationFrame(cancelled + 2));
      requestAnimationFrame(() => seen.push('cancelled in its frame'));
      cancelAnimationFrame(cancelled);
      const first = await frame();
      requestAnimationFrame(() => seen.push('a')); requestAnimationFrame(() => seen.push('b'));
      const second = await frame();
      console.log(JSON.stringify({ native, seen, later: second > first }));`, '--renderer', 'browser'));
    expect(JSON.parse(stdout)).toEqual({ native: false, seen: ['a', 'b'], later: true });
  });

  test('--browser-url tells when it cannot connect', async () => {
    const { code, stderr } = await run(dir, fixture('cube.gltf'), '--snapshot', 'no.png', '--browser-url', 'ws://127.0.0.1:9/');
    expect(code).toBe(1);
    expect(stderr).toContain('Cannot connect to the browser');
  });

  // The viewer config in a GLB names the render manager it was saved with
  test.skipIf(!chromium || !existsSync(chromium))('a GLB saved with one renderer opens with the other', async () => {
    const size = ['-W', '64', '-H', '64', '--env-map', 'env.hdr', '--samples', '1'];
    for (const [from, to] of [['webgpu', 'browser'], ['browser', 'webgpu']]) {
      ok(await run(dir, fixture('cube.gltf'), '--renderer', from, '--snapshot', 'x.png', '-o', `${from}.glb`, ...size));
      ok(await run(dir, `${from}.glb`, '--renderer', to, '--snapshot', `${to}.png`, '--transparent', ...size));
      expect(await covered(`${to}.png`), `${from} to ${to}`).toBeGreaterThan(0.05);
    }
  });
});
