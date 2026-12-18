import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const SRC = resolve(import.meta.dirname, '../src');
export const fixture = name => resolve(import.meta.dirname, 'fixtures', name);

/** A folder like a user's project: threepipe (this repo's build) in node_modules, and a small environment map. */
export function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), 'threepipe-cli-test-'));
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(resolve(import.meta.dirname, '../../..'), join(dir, 'node_modules/threepipe'), 'junction');
  // 16 x 8, light from above (RGBE: 2^(e - 128) * m / 256)
  const pixels = Buffer.alloc(16 * 8 * 4);
  for (let i = 0; i < 16 * 8; i++) pixels.set(i < 64 ? [200, 210, 220, 130] : [120, 110, 100, 128], i * 4);
  writeFileSync(join(dir, 'env.hdr'), Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 8 +X 16\n'), pixels]));
  return dir;
}

/** Run the command. Never throws: `{code, stdout, stderr}`. */
export const run = (cwd, ...args) => new Promise(done => {
  const child = execFile(process.execPath, [join(SRC, 'main.mjs'), ...args], { cwd, timeout: 50000 },
    (error, stdout, stderr) => done({ code: error ? error.code ?? 1 : 0, stdout, stderr }));
  child.stdin.end();
});
