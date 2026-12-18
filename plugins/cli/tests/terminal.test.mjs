/* eslint-disable no-control-regex -- terminal sequences */
import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { decodeAsync } from 'sixel';
import { detectProtocol, encodeForTerminal } from '../src/terminal.mjs';

const silent = () => [];

describe('detectProtocol', () => {
  test.each([
    ['kitty', { TERM: 'xterm-kitty' }], ['kitty', { TERM_PROGRAM: 'ghostty' }], ['iterm2', { TERM_PROGRAM: 'iTerm.app' }], ['iterm2', { TERM_PROGRAM: 'WezTerm' }],
    ['iterm2', { TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '1.110.0' }], ['blocks', { TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '1.70.0' }],
    ['blocks', { TERM: 'tmux-256color', KITTY_WINDOW_ID: '1' }], ['blocks', { TERM: 'xterm-256color' }],
  ])('%s for %o', async (protocol, env) => expect(await detectProtocol(env, silent)).toBe(protocol));

  test('sixel when the terminal says so', async () => expect(await detectProtocol({}, () => ['62', '4'])).toBe('sixel'));
});

describe('encodeForTerminal', () => {
  // red over blue, on the left half; nothing on the right
  const image = sharp(Buffer.from([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 255, 0, 0, 0, 0]), { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();

  test('half blocks: two pixels a cell', async () => {
    expect(await encodeForTerminal(await image, { protocol: 'blocks', columns: 2, rows: 1 })).toBe('\x1b[38;2;255;0;0;48;2;0;0;255m▀\x1b[0m \x1b[0m\n');
  });
  test('kitty: a PNG in chunks, the last one marked', async () => {
    let seed = 1;
    const noise = await sharp(Buffer.from(Array.from({ length: 100 * 100 * 3 }, () => (seed = seed * 48271 % 2147483647) & 255)), { raw: { width: 100, height: 100, channels: 3 } }).png().toBuffer();
    const chunks = (await encodeForTerminal(noise, { protocol: 'kitty' })).match(/\x1b_G([^;]*);([^\x1b]*)\x1b\\/g);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toContain('a=T,f=100,q=2,m=1;iVBOR');
    expect(chunks.at(-1)).toContain('m=0;');
  });
  test('iterm2', async () => {
    expect(await encodeForTerminal(await image, { protocol: 'iterm2' })).toMatch(/^\x1b\]1337;File=inline=1;.*:iVBOR.*\x07\n$/);
  });
  test('sixel: the picture, decoded again, also with transparency', async () => {
    // a colour gradient in a circle, transparent around it
    const size = 60, rgba = Buffer.alloc(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const x = i % size, y = Math.floor(i / size);
      if (Math.hypot(x - 30, y - 30) < 25) rgba.set([x * 4, y * 4, 128, 255], i * 4);
    }
    const png = await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer();
    const { width, data32 } = await decodeAsync(await encodeForTerminal(png, { protocol: 'sixel' })); // rows can be padded
    const decoded = new Uint8Array(data32.buffer, data32.byteOffset, data32.byteLength);
    let error = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++)
      error += Math.abs(decoded[(y * width + x) * 4 + c] - rgba[(y * size + x) * 4 + c]) / (size * size * 3);
    expect(error).toBeLessThan(4);
  });
});
