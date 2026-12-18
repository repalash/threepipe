/**
 * Draw an image in the terminal: Kitty, iTerm2 or Sixel graphics (real pixels), or coloured half blocks anywhere else.
 */

/* eslint-disable no-control-regex -- terminal sequences */
import { requireOptional } from './optional.mjs';

export const PROTOCOLS = ['kitty', 'iterm2', 'sixel', 'blocks'];

/** The best protocol of this terminal, from its environment; `sixel` is asked for, as no variable tells it. */
export async function detectProtocol(env = process.env, query = queryAttributes) {
  const { TERM = '', TERM_PROGRAM = '', TERM_PROGRAM_VERSION = '' } = env;
  const version = TERM_PROGRAM_VERSION.split('.').map(Number);
  const atLeast = (major, minor) => version[0] > major || version[0] === major && version[1] >= minor;
  if (env.TMUX || TERM.startsWith('screen') || TERM.startsWith('tmux')) return 'blocks'; // images need passthrough turned on
  if (env.KITTY_WINDOW_ID || TERM === 'xterm-kitty' || TERM === 'xterm-ghostty' || TERM_PROGRAM === 'ghostty' || TERM_PROGRAM === 'WarpTerminal') return 'kitty';
  if (TERM_PROGRAM === 'iTerm.app' || TERM_PROGRAM === 'WezTerm' || TERM_PROGRAM === 'mintty') return 'iterm2';
  if (TERM_PROGRAM === 'vscode' && atLeast(1, 80)) return 'iterm2'; // terminal.integrated.enableImages
  return (await query()).includes('4') ? 'sixel' : 'blocks';
}

/** The terminal's primary device attributes (DA1); '4' among them is Sixel. Empty when it doesn't answer. */
function queryAttributes(timeout = 150) {
  const { stdin, stderr } = process;
  if (!stdin.isTTY || !stderr.isTTY) return [];
  return new Promise(resolve => {
    let answer = '';
    const wasRaw = stdin.isRaw;
    const done = () => {
      clearTimeout(timer);
      stdin.off('data', read);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      resolve(/\x1b\[\?([\d;]+)c/.exec(answer)?.[1].split(';') ?? []);
    };
    const read = data => { answer += data; if (/\x1b\[\?[\d;]*c/.test(answer)) done(); };
    const timer = setTimeout(done, timeout);
    stdin.setRawMode(true);
    stdin.on('data', read);
    stdin.resume();
    stderr.write('\x1b[c');
  });
}

/**
 * The text that draws `image` (any file sharp reads) in a terminal.
 * @param {Buffer|string} image
 * @param {{protocol: 'kitty'|'iterm2'|'sixel'|'blocks', columns?: number, rows?: number}} options the space to fill
 */
export async function encodeForTerminal(image, { protocol, columns = 80, rows = 24 }) {
  const { default: sharp } = await requireOptional('sharp');
  // a cell is about twice as tall as wide: 10 x 20 px for the pixel protocols, 1 x 2 for half blocks
  const [cellW, cellH] = protocol === 'blocks' ? [1, 2] : [10, 20];
  const fitted = sharp(image).resize({ width: columns * cellW, height: rows * cellH, fit: 'inside', withoutEnlargement: protocol !== 'blocks' });

  if (protocol === 'kitty' || protocol === 'iterm2') {
    const { data, info } = await fitted.png().toBuffer({ resolveWithObject: true });
    const base64 = data.toString('base64');
    if (protocol === 'iterm2') return `\x1b]1337;File=inline=1;size=${data.length};width=${info.width}px;height=${info.height}px;preserveAspectRatio=1:${base64}\x07\n`;
    let out = '';
    for (let i = 0; i < base64.length; i += 4096) // at most 4096 bytes a chunk; q=2: no answer on stdin
      out += `\x1b_G${i ? '' : 'a=T,f=100,q=2,'}m=${i + 4096 < base64.length ? 1 : 0};${base64.slice(i, i + 4096)}\x1b\\`;
    return out + '\n';
  }

  if (protocol === 'sixel') fitted.flatten({ background: '#000' }); // the encoder garbles images with transparency
  const { data, info: { width, height } } = await fitted.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (protocol === 'sixel') {
    const { default: sixel } = await import('sixel');
    return sixel.image2sixel(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width, height, 256, 1) + '\n';
  }
  let out = '';
  const at = (x, y) => y < height && data[(y * width + x) * 4 + 3] > 127 ? Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)).join(';') : null;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x++) {
      const top = at(x, y), bottom = at(x, y + 1);
      out += top ? `\x1b[38;2;${top};${bottom ? '48;2;' + bottom : '49'}m▀` : bottom ? `\x1b[38;2;${bottom};49m▄` : '\x1b[0m ';
    }
    out += '\x1b[0m\n';
  }
  return out;
}
