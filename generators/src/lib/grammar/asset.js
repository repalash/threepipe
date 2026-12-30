// A grammar asset (threepipe's, not part of the symbios-shape port): CGA text and a registry as JSON data, made into
// what a derivation and buildObject need.
//
// The text is the dialect of grammar.ts, one statement per line or over several: a statement starts on a line that
// begins with a name or `attr`, `const`, `style`; a line that begins with white space, `|`, `}` or `)` (after any
// comment), or inside a block comment, continues it. Comments are `//` and `/* … */` (over lines too). A few `// @…` comment lines describe the grammar for its generator module:
//
//     // @label Detailed villa          the module's label
//     // @doc A modern villa: …         its description
//     // @credit TheJanusStream, …      who made the grammar (and its licence)
//     // @lot 20 x 16                   the lot's default width and depth (metres)
//     // @seed 99                       the default seed
//     // @root Lot                      the rule the lot starts from (default Lot)
//     // @param Floors 1..12 step 1 "Floors"   an attr's range, step and label in the panel
//     // @param width 20..40 step 0.5           the lot's (`width`, `depth`)
//
// The registry: `{materials?: {<id>: {color: '#rrggbb', roughness?, metalness?, opacity?}}, meshes?: {<id>: 'stretch' |
// 'round'}, roundSegments?, defaultMaterial?: {color, …}, pieces?: {<id>: {url, fit?, rotate?, size?, offset?, key?}}}`.
// A material id is a `Mat("…")` of the grammar, a mesh id an `I("…")`: 'stretch' stretches its UVs to [0, 1] (once
// per face), 'round' renders it as an elliptical prism (registry.ts); a piece draws it as a model file of the
// catalog (pieces.ts), on its files host over https. Unknown keys and bad values are errors that name the field.
import { isShapeError } from './error.js';
import { parseStatement } from './grammar.js';
import { Interpreter } from './interpreter.js';
import { checkGenPiece, isGenPiece } from './pieces-gen.js';
import { WEATHER_KEYS } from './weather.js';
import { ShapeRegistry } from './registry.js';
/** A grammar asset's error: `field` names what is wrong (`registry.materials.Brick.color`, `grammar:12`) */
export class GrammarAssetError extends Error {
    constructor(field, message, options) {
        super(`${field}: ${message}`);
        this.name = 'GrammarAssetError';
        this.field = field;
        this.cause = options?.cause;
    }
}
/** Whether `e` is a {@link GrammarAssetError} */
export function isGrammarAssetError(e) {
    return e instanceof Error && e.name === 'GrammarAssetError' && typeof e.field === 'string';
}
/** Whether a catalog material's file is an image (a texture of the catalog): the material is made with it as its map */
export function isImageUrl(url) {
    return /\.(png|jpe?g|webp|avif)(\?|#|$)/i.test(url);
}
const DIRECTIVES = ['label', 'doc', 'credit', 'lot', 'seed', 'root', 'param'];
/**
 * A text with its comments as spaces (newlines kept, `"…"` strings as they are, as the parser lexes them:
 * grammar.ts `comment`), for each line whether it starts inside a block comment, and the `// @…` lines (a `//`
 * comment that is the line's first text)
 */
function blankComments(text) {
    const out = [];
    const inComment = [];
    const directives = [];
    let block = false, blockLine = 0;
    text.split(/\r?\n/).forEach((line, i) => {
        inComment.push(block);
        let code = '', string = false;
        for (let k = 0; k < line.length; k++) {
            const c = line[k];
            if (block) {
                if (c === '*' && line[k + 1] === '/') {
                    block = false;
                    code += '  ';
                    k++;
                }
                else
                    code += ' ';
            }
            else if (string) {
                code += c;
                if (c === '"')
                    string = false;
            }
            else if (c === '"') {
                string = true;
                code += c;
            }
            else if (c === '/' && line[k + 1] === '*') {
                block = true;
                blockLine = i + 1;
                code += '  ';
                k++;
            }
            else if (c === '/' && line[k + 1] === '/') {
                const d = code.trim() === '' && /^\/\/\s*@(\w+)\s*(.*?)\s*$/.exec(line.slice(k));
                if (d)
                    directives.push({ line: i + 1, key: d[1], value: d[2] });
                code += ' '.repeat(line.length - k);
                break;
            }
            else
                code += c;
        }
        out.push(code);
    });
    if (block)
        throw new GrammarAssetError(`grammar:${blockLine}`, 'a /* comment that is not closed');
    return { code: out, inComment, directives };
}
/** The statements of a CGA text and its `// @…` lines; a statement that does not parse is an error with its line */
export function parseGrammarText(text) {
    const out = { statements: [], attrs: [], styles: [], stylePresets: {}, params: {} };
    const { code, inComment, directives } = blankComments(text);
    for (const d of directives)
        parseDirective(out, d.key, d.value, d.line);
    // the statements: from a line that starts one to the next. A line continues the statement before when it starts
    // with white space, inside a block comment, or (after comments) with `|`, `}` or `)`. Comments are blanks here.
    const starts = [];
    const raws = text.split(/\r?\n/);
    code.forEach((line, i) => {
        const lead = line.trimStart();
        if (lead === '')
            return;
        if (starts.length && (inComment[i] || /^\s/.test(raws[i]) || /^[|})]/.test(lead)))
            starts[starts.length - 1].src.push(line);
        else
            starts.push({ line: i + 1, src: [line] });
    });
    const flats = new Map(), styleLines = new Map();
    for (const { line, src } of starts) {
        let stmt;
        try {
            stmt = parseStatement(src.join('\n'));
        }
        catch (e) {
            if (isShapeError(e))
                throw new GrammarAssetError(`grammar:${line}`, e.message, { cause: e });
            throw e;
        }
        out.statements.push(stmt);
        if ('Attr' in stmt)
            out.attrs.push({ name: stmt.Attr.name, value: stmt.Attr.value });
        else if ('Style' in stmt) {
            const { name, extends: base, overrides } = stmt.Style;
            const flat = new Map();
            if (base !== null) {
                const b = flats.get(base);
                if (!b)
                    throw new GrammarAssetError(`grammar:${line}`, `style ${name} extends unknown style ${base}`);
                for (const [k, v] of b)
                    flat.set(k, v);
            }
            for (const [k, v] of overrides)
                flat.set(k, v);
            flats.set(name, flat);
            styleLines.set(name, line);
            out.styles.push(name);
        }
    }
    // a style is a preset of the attr sliders: it may set only attrs
    for (const [name, flat] of flats) {
        const preset = Object.fromEntries(out.attrs.map(a => [a.name, a.value]));
        for (const [k, v] of flat) {
            if (!(k in preset))
                throw new GrammarAssetError(`grammar:${styleLines.get(name)}`, `style ${name} sets ${k}, which is not an attr`);
            preset[k] = v;
        }
        out.stylePresets[name] = preset;
    }
    // a @param is of an attr, or of the lot (`width`, `depth`); its default (the attr's value, the @lot's) in its range
    for (const [name, spec] of Object.entries(out.params)) {
        const lotSide = name === 'width' ? 0 : name === 'depth' ? 1 : undefined;
        const attr = out.attrs.find(a => a.name === name);
        if (lotSide === undefined && !attr)
            throw new GrammarAssetError(`grammar: @param ${name}`, `there is no attr ${name}`);
        const value = lotSide !== undefined ? (out.lot ?? [16, 16])[lotSide] : attr.value;
        if (value < spec.min || value > spec.max) {
            throw new GrammarAssetError(`grammar: @param ${name}`, `the default ${value} is outside ${spec.min}..${spec.max}`);
        }
    }
    return out;
}
function parseDirective(out, key, value, line) {
    const field = `grammar:${line} @${key}`;
    if (!DIRECTIVES.includes(key))
        throw new GrammarAssetError(field, `unknown (one of ${DIRECTIVES.map(d => '@' + d).join(', ')})`);
    const number = (s) => {
        const v = Number(s);
        if (s.trim() === '' || !Number.isFinite(v))
            throw new GrammarAssetError(field, `${JSON.stringify(s)} is not a number`);
        return v;
    };
    if (key === 'label' || key === 'doc' || key === 'credit')
        out[key] = value;
    else if (key === 'root') {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value))
            throw new GrammarAssetError(field, `${JSON.stringify(value)} is not a rule name`);
        out.root = value;
    }
    else if (key === 'seed') {
        const v = number(value);
        if (!Number.isInteger(v) || v < 0)
            throw new GrammarAssetError(field, `${value} is not a whole number ≥ 0`);
        out.seed = v;
    }
    else if (key === 'lot') {
        const m = /^(\S+)\s*x\s*(\S+)$/.exec(value);
        if (!m)
            throw new GrammarAssetError(field, `${JSON.stringify(value)} is not "<width> x <depth>"`);
        const w = number(m[1]), d = number(m[2]);
        if (w <= 0 || d <= 0)
            throw new GrammarAssetError(field, 'the lot\'s width and depth are > 0');
        out.lot = [w, d];
    }
    else {
        // @param Name min..max [step s] ["Label"]
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+(\S+?)\.\.(\S+)(?:\s+step\s+(\S+))?(?:\s+"([^"]*)")?$/.exec(value);
        if (!m)
            throw new GrammarAssetError(field, `${JSON.stringify(value)} is not "<attr> <min>..<max> [step <s>] ["<label>"]"`);
        const spec = { min: number(m[2]), max: number(m[3]) };
        if (spec.min > spec.max)
            throw new GrammarAssetError(field, `min ${spec.min} > max ${spec.max}`);
        if (m[4] !== undefined) {
            spec.step = number(m[4]);
            if (spec.step <= 0)
                throw new GrammarAssetError(field, 'the step is > 0');
        }
        if (m[5] !== undefined)
            spec.label = m[5];
        out.params[m[1]] = spec;
    }
}
/** An interpreter of the grammar's statements (a fresh one: `derive` reads its attrs, style and seed) */
export function grammarInterpreter(grammar) {
    const interp = new Interpreter();
    for (const s of grammar.statements)
        interp.addStatement(s);
    return interp;
}
const COLOR = /^#[0-9a-fA-F]{6}$/;
function checkKeys(field, value, keys) {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        throw new GrammarAssetError(field, 'is not an object');
    for (const k of Object.keys(value)) {
        if (!keys.includes(k))
            throw new GrammarAssetError(`${field}.${k}`, `unknown key (one of ${keys.join(', ')})`);
    }
    return value;
}
/** Whether a registry material is a catalog one */
export function isCatalogMaterial(m) {
    return 'catalog' in m;
}
/** An https URL on the catalog's files host, or an error naming the field */
function checkFileUrl(field, value) {
    let url;
    try {
        url = typeof value === 'string' ? new URL(value) : undefined;
    }
    catch {
        url = undefined;
    }
    if (!url || url.protocol !== 'https:' || url.hostname !== PIECE_HOST) {
        throw new GrammarAssetError(field, `${JSON.stringify(value)} is not an https URL on ${PIECE_HOST}`);
    }
}
const CATALOG_KEY = /^[^/\s]+\/[^/\s]+$/;
function checkWeather(field, value) {
    const w = checkKeys(field, value, Object.keys(WEATHER_KEYS));
    for (const [k, v] of Object.entries(w)) {
        const kind = WEATHER_KEYS[k];
        const bad = kind === 'colour' ? typeof v !== 'string' || !COLOR.test(v)
            : typeof v !== 'number' || !Number.isFinite(v) || (kind === 'strength' || kind === 'fraction' ? v < 0 || v > 1 : kind === 'metres' ? v <= 0 || v > 100 : Math.abs(v) > 1e4);
        if (bad) {
            const what = { colour: 'a \'#rrggbb\' colour', strength: 'a number from 0 to 1', fraction: 'a number from 0 to 1', metres: 'a number > 0 (metres)', height: 'a height (metres)' }[kind];
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not ${what}`);
        }
    }
}
function checkCatalogMaterial(field, value) {
    const m = checkKeys(field, value, ['catalog', 'url', 'scale', 'rotate', 'tint', 'color', 'weather', 'bump', 'roughness']);
    if (m.weather !== undefined)
        checkWeather(`${field}.weather`, m.weather);
    if (typeof m.catalog !== 'string' || !CATALOG_KEY.test(m.catalog))
        throw new GrammarAssetError(`${field}.catalog`, `${JSON.stringify(m.catalog)} is not a catalog key <source>/<name>`);
    checkFileUrl(`${field}.url`, m.url);
    // (an image's own: its bump and roughness; a material file has its own)
    for (const k of ['bump', 'roughness']) {
        if (m[k] === undefined)
            continue;
        if (!isImageUrl(m.url))
            throw new GrammarAssetError(`${field}.${k}`, `only a material made from an image takes ${k} (the material file has its own)`);
        if (typeof m[k] !== 'number' || !(m[k] >= 0 && m[k] <= 1))
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(m[k])} is not a number from 0 to 1`);
    }
    if (m.scale !== undefined && (typeof m.scale !== 'number' || !(m.scale > 0 && m.scale <= 1000))) {
        throw new GrammarAssetError(`${field}.scale`, `${JSON.stringify(m.scale)} is not a number > 0 (metres per repeat)`);
    }
    if (m.rotate !== undefined && (typeof m.rotate !== 'number' || !Number.isFinite(m.rotate))) {
        throw new GrammarAssetError(`${field}.rotate`, `${JSON.stringify(m.rotate)} is not a number (degrees)`);
    }
    for (const k of ['tint', 'color']) {
        if (m[k] !== undefined && (typeof m[k] !== 'string' || !COLOR.test(m[k])))
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(m[k])} is not a '#rrggbb' colour`);
    }
    return m;
}
function checkMaterial(field, value, catalog = false) {
    if (catalog && typeof value === 'object' && value !== null && 'catalog' in value)
        return checkCatalogMaterial(field, value);
    const m = checkKeys(field, value, catalog ? ['color', 'roughness', 'metalness', 'opacity', 'weather'] : ['color', 'roughness', 'metalness', 'opacity']);
    if (m.weather !== undefined)
        checkWeather(`${field}.weather`, m.weather);
    if (typeof m.color !== 'string' || !COLOR.test(m.color))
        throw new GrammarAssetError(`${field}.color`, `${JSON.stringify(m.color)} is not a '#rrggbb' colour`);
    for (const k of ['roughness', 'metalness', 'opacity']) {
        const v = m[k];
        if (v !== undefined && (typeof v !== 'number' || !(v >= 0 && v <= 1)))
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not a number from 0 to 1`);
    }
    return m;
}
/** A registry's JSON text (or its value), checked: unknown keys and bad values are errors naming the field */
export function parseGrammarRegistry(json) {
    let value = json;
    if (typeof json === 'string') {
        try {
            value = json.trim() === '' ? {} : JSON.parse(json);
        }
        catch (e) {
            throw new GrammarAssetError('registry', `not JSON (${e.message})`, { cause: e });
        }
    }
    const r = checkKeys('registry', value, ['materials', 'meshes', 'roundSegments', 'defaultMaterial', 'pieces', 'post', 'final']);
    if (r.materials !== undefined) {
        const ms = checkKeys('registry.materials', r.materials, Object.keys(r.materials));
        for (const [id, m] of Object.entries(ms))
            checkMaterial(`registry.materials.${id}`, m, true);
    }
    if (r.meshes !== undefined) {
        const ms = checkKeys('registry.meshes', r.meshes, Object.keys(r.meshes));
        for (const [id, mode] of Object.entries(ms)) {
            if (mode !== 'stretch' && mode !== 'round')
                throw new GrammarAssetError(`registry.meshes.${id}`, `${JSON.stringify(mode)} is not 'stretch' or 'round'`);
        }
    }
    if (r.roundSegments !== undefined && (typeof r.roundSegments !== 'number' || !Number.isInteger(r.roundSegments) || r.roundSegments < 0)) {
        throw new GrammarAssetError('registry.roundSegments', `${JSON.stringify(r.roundSegments)} is not a whole number ≥ 0`);
    }
    if (r.defaultMaterial !== undefined)
        checkMaterial('registry.defaultMaterial', r.defaultMaterial);
    if (r.pieces !== undefined) {
        const ps = checkKeys('registry.pieces', r.pieces, Object.keys(r.pieces));
        for (const [id, p] of Object.entries(ps))
            checkPiece(`registry.pieces.${id}`, p);
    }
    if (r.post !== undefined) {
        if (!Array.isArray(r.post))
            throw new GrammarAssetError('registry.post', 'is not an array of stages');
        r.post.forEach((e, i) => {
            const ok = typeof e === 'string' ? e.length > 0
                : typeof e === 'object' && e !== null && !Array.isArray(e) && typeof e.stage === 'string';
            if (!ok)
                throw new GrammarAssetError(`registry.post.${i}`, `${JSON.stringify(e)} is not a stage name or {"stage": <name>, ...options}`);
        });
    }
    if (r.final !== undefined && typeof r.final !== 'boolean') {
        const f = checkKeys('registry.final', r.final, Object.keys(Object(r.final)));
        for (const [k, v] of Object.entries(f)) {
            if (!Array.isArray(v) || v.length !== 2 || !v.every(x => typeof x === 'number' && Number.isFinite(x))) {
                throw new GrammarAssetError(`registry.final.${k}`, `${JSON.stringify(v)} is not [min, max]`);
            }
        }
    }
    return r;
}
/** The host of the catalog's files: a piece's file is there (a content-addressed `a/` folder, or threepipe's `p/`) */
export const PIECE_HOST = 'files.threepipe.org';
function checkPiece(field, value) {
    if (typeof value === 'object' && value !== null && !Array.isArray(value) && isGenPiece(value)) {
        const e = checkGenPiece(value);
        if (e)
            throw new GrammarAssetError(`${field}.${e.key}`, e.message);
        return;
    }
    const p = checkKeys(field, value, ['url', 'fit', 'rotate', 'size', 'offset', 'key']);
    checkFileUrl(`${field}.url`, p.url);
    if (p.fit !== undefined && p.fit !== 'stretch' && p.fit !== 'fit' && p.fit !== 'tile') {
        throw new GrammarAssetError(`${field}.fit`, `${JSON.stringify(p.fit)} is not 'stretch', 'fit' or 'tile'`);
    }
    if (p.rotate !== undefined && (typeof p.rotate !== 'number' || !Number.isFinite(p.rotate))) {
        throw new GrammarAssetError(`${field}.rotate`, `${JSON.stringify(p.rotate)} is not a number (degrees)`);
    }
    const vector = (k, positive) => {
        const v = p[k];
        if (v === undefined)
            return;
        if (!Array.isArray(v) || v.length !== 3 || !v.every(x => typeof x === 'number' && Number.isFinite(x) && (!positive || x > 0))) {
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not [x, y, z]${positive ? ' of numbers > 0' : ''}`);
        }
    };
    vector('size', true);
    vector('offset', false);
    if (p.key !== undefined && (typeof p.key !== 'string' || !CATALOG_KEY.test(p.key))) {
        throw new GrammarAssetError(`${field}.key`, `${JSON.stringify(p.key)} is not a catalog key <source>/<name>`);
    }
}
/**
 * The registry of a grammar's data, and the material callback of buildObject: a threepipe PhysicalMaterial per
 * material id, made when a terminal first uses it (each call makes new ones: they belong to the built object); a
 * catalog material is the loaded one in `catalogMaterials` (by material id), else its plain colour. Each piece with its
 * loaded model in `pieces` is a registered mesh (registry.rs `register_mesh`); a generated piece is not registered (it
 * stays procedural: buildObject's `pieceMesh` gives its mesh).
 */
export function grammarRegistry(data, THREE, pieces, catalogMaterials) {
    const registry = new ShapeRegistry();
    for (const id of Object.keys(data.pieces ?? {})) {
        const asset = pieces?.get(id);
        if (asset !== undefined)
            registry.registerMesh(id, asset);
    }
    for (const [id, mode] of Object.entries(data.meshes ?? {})) {
        if (mode === 'stretch')
            registry.registerStretchMesh(id);
        else
            registry.registerRoundMesh(id);
    }
    if (data.roundSegments !== undefined)
        registry.setRoundSegments(data.roundSegments);
    const make = (m, name) => {
        const opacity = m.opacity ?? 1;
        const mat = new THREE.PhysicalMaterial({
            name, roughness: m.roughness ?? 1, metalness: m.metalness ?? 0, opacity, transparent: opacity < 1,
        });
        mat.color.setStyle(m.color, THREE.SRGBColorSpace);
        return mat;
    };
    if (data.defaultMaterial)
        registry.defaultMaterial = make(data.defaultMaterial, 'default');
    const made = new Map();
    const material = (id) => {
        const m = data.materials?.[id];
        if (!m)
            return undefined;
        if (isCatalogMaterial(m)) {
            const loaded = catalogMaterials?.get(id);
            if (loaded !== undefined)
                return loaded;
        }
        let mat = made.get(id);
        // a catalog material not loaded: its plain colour
        if (!mat)
            made.set(id, mat = make(isCatalogMaterial(m) ? { color: m.color ?? m.tint ?? '#808080' } : m, id));
        return mat;
    };
    return { registry, material };
}
