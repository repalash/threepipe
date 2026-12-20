/**
 * Where scripts find three, threepipe and the CLI, wherever they are run from.
 *
 *   @threepipe/cli   always this CLI, so a script and the command share one viewer
 *   threepipe        the project's (from the working directory), else the CLI's own
 *   three            the script's own, else the one of that threepipe
 *
 * So a project keeps its own three.js version, and a script in an empty folder still runs. Also serves the code of
 * `-e` as a module in the working directory, so it runs exactly like a file there.
 */

import { registerHooks } from 'node:module';
import { existsSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SRC = new URL('./', import.meta.url).href;
const OWN = /^(three|threepipe|@threepipe\/[\w-]+|webgpu|@drawcall\/webgpu|sharp|playwright)(\/|$)/;
const evals = new Map();
let installed = false;

export function installResolver(cwd = process.cwd()) {
  if (installed) return;
  installed = true;
  const project = pathToFileURL(cwd + '/').href + '[project].mjs', cli = SRC + 'index.mjs';

  registerHooks({
    resolve(specifier, context, next) {
      if (evals.has(specifier)) return { url: specifier, format: 'module', shortCircuit: true };
      if (!OWN.test(specifier)) return next(specifier, context);
      if (/^@threepipe\/cli(\/|$)/.test(specifier)) return next(specifier, { ...context, parentURL: cli });
      const from = parentURL => () => next(specifier, { ...context, parentURL });
      const fromCli = context.parentURL?.startsWith(SRC);
      return first([
        fromCli ? from(project) : () => next(specifier, context),
        from(project),
        ...specifier.startsWith('three/') || specifier === 'three' ? [() => {
          const threepipe = first([project, cli].map(parentURL => () => next('threepipe', { ...context, parentURL })));
          return from(threepipe.url)();
        }] : [],
        from(cli),
      ]);
    },
    load(url, context, next) {
      return evals.has(url) ? { format: 'module', source: evals.get(url), shortCircuit: true } : next(url, context);
    },
  });
}

/** The first that resolves. When none does, the first error: it names the script that asked. */
function first(attempts) {
  let error;
  for (const attempt of attempts) {
    try { return attempt(); } catch (e) {
      if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
      error ??= e;
    }
  }
  throw error;
}

/**
 * The folders of the packages the browser page gets: threepipe, the three it was built with (for three/addons), and the
 * WebGi plugins, if they are installed.
 * @returns {{threepipe: string, three: string, 'webgi-plugins'?: string}}
 */
export function packageFolders(cwd = process.cwd()) {
  const project = pathToFileURL(cwd + '/').href;
  const find = (name, parents) => {
    for (const parent of parents) for (let dir = new URL('./', parent), last; dir.href !== last; last = dir.href, dir = new URL('../', dir)) {
      const folder = new URL(`./node_modules/${name}/`, dir);
      if (existsSync(new URL('package.json', folder))) return realpathSync(folder);
    }
  };
  const threepipe = find('threepipe', [project, SRC]);
  if (!threepipe) throw new Error("Cannot find the package 'threepipe'. Install: npm install threepipe");
  const beside = pathToFileURL(threepipe + '/').href;
  return { threepipe, three: find('three', [beside, project]), 'webgi-plugins': find('@threepipe/webgi-plugins', [project, beside, SRC]) };
}

/** Make a module of `code` in `cwd`, and return its URL to import. */
export function evalModule(code, cwd = process.cwd()) {
  const url = `${pathToFileURL(cwd + '/').href}[eval${evals.size + 1}].mjs`;
  evals.set(url, code);
  return url;
}
