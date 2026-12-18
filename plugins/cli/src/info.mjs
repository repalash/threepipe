/**
 * Info formatting — text output with grep-friendly prefixes and collapsing,
 * plus scene tree rendering with box-drawing characters.
 */

import { formatBytes } from './logger.mjs';

const LABEL_WIDTH = 15;

function label(name) { return (name + ':').padEnd(LABEL_WIDTH); }
function pad(str, width) { return String(str).padEnd(width); }

// ─── Section helpers ─────────────────────────────────────────────────────────

/**
 * Render a section: summary line + detail lines with collapsing.
 * @param {string} name — section label (e.g., "Meshes")
 * @param {string} summary — summary text after count
 * @param {any[]} items — items to render
 * @param {function} renderItem — (item, verbose) => string
 * @param {{ verbose?: boolean, maxItems?: number }} opts
 */
function section(name, count, summary, items, renderItem, { verbose = false, maxItems = 5 } = {}) {
  const lines = [];
  const summaryLine = summary ? `${count} (${summary})` : String(count);
  lines.push(`${label(name)}${summaryLine}`);

  if (count === 0 || !items?.length) return lines.join('\n');

  const limit = verbose ? items.length : maxItems;
  const shown = items.slice(0, limit);
  for (const item of shown) {
    lines.push('  ' + renderItem(item, verbose));
  }
  if (items.length > limit) {
    lines.push(`  ... +${items.length - limit} more`);
  }
  return lines.join('\n');
}

// ─── Item renderers ──────────────────────────────────────────────────────────

function renderMesh(m, verbose) {
  let line = `mesh:${pad(m.name, 16)} vertices=${pad(m.vertices, 7)} triangles=${pad(m.triangles, 7)} material=${m.material || 'none'}`;
  if (verbose) {
    if (m.attributes?.length) line += `  attributes=${m.attributes.join(',')}`;
    if (m.indexed) line += '  indexed=true';
    if (m.skinned) line += '  skinned=true';
    if (m.instanced) line += '  instanced=true';
  }
  return line;
}

function renderMaterial(m, verbose) {
  let line = `material:${pad(m.name, 12)} type=${pad(m.type, 10)} roughness=${pad(m.roughness?.toFixed(2) ?? 'n/a', 5)} metalness=${pad(m.metalness?.toFixed(2) ?? 'n/a', 5)}`;
  if (m.maps?.length) line += `  maps=${m.maps.join(',')}`;
  if (m.transmission > 0) line += `  transmission=${m.transmission.toFixed(2)}`;
  if (m.alphaMode !== 'OPAQUE') line += `  alpha=${m.alphaMode}`;
  if (verbose) {
    if (m.color) line += `  color=${m.color}`;
    if (m.clearcoat > 0) line += `  clearcoat=${m.clearcoat.toFixed(2)}`;
    if (m.sheen > 0) line += `  sheen=${m.sheen.toFixed(2)}`;
    if (m.ior && Math.abs(m.ior - 1.5) > 0.001) line += `  ior=${m.ior.toFixed(2)}`;
  }
  return line;
}

function renderTexture(t, verbose) {
  let line = `texture:${pad(t.name, 24)} ${t.width}x${t.height}  ${pad(t.colorSpace, 7)}`;
  if (verbose && t.slots?.length) line += `  slots=${t.slots.join(',')}`;
  if (verbose && t.mimeType) line += `  mime=${t.mimeType}`;
  return line;
}

function renderCamera(c) {
  return `camera:${pad(c.name, 16)} ${c.type}  fov=${c.fov ?? 'n/a'}  near=${c.near}  far=${c.far}`;
}

function renderLight(l) {
  return `light:${pad(l.name, 16)} ${l.type}  intensity=${l.intensity}${l.color ? '  color=' + l.color : ''}`;
}

function renderAnimation(a) {
  return `animation:${pad(a.name, 12)} duration=${a.duration.toFixed(2)}s  channels=${a.channels}  keyframes=${a.keyframes}`;
}

// ─── Main text formatter ─────────────────────────────────────────────────────

/**
 * Format detailed stats as text with grep-friendly prefixes and collapsing.
 */
export function formatInfoText(stats, { verbose = false, maxItems = 5 } = {}) {
  const lines = [];
  const opts = { verbose, maxItems };

  // File header
  const fileParts = [];
  if (stats.file) fileParts.push(stats.file.split('/').pop());
  if (stats.fileSize) fileParts.push(formatBytes(stats.fileSize));
  if (stats.formatDescription) fileParts.push(stats.formatDescription);
  if (fileParts.length) lines.push(`${label('File')}${fileParts.join(', ')}`);
  if (stats.generator) lines.push(`${label('Generator')}${stats.generator}`);
  if (stats.copyright) lines.push(`${label('Copyright')}${stats.copyright}`);
  if (stats.extensionsUsed?.length) lines.push(`${label('Extensions')}${stats.extensionsUsed.join(', ')}`);
  lines.push('');

  // Meshes
  const meshSummary = `${stats.vertexCount.toLocaleString('en-US')} vertices, ${stats.triangleCount.toLocaleString('en-US')} triangles`;
  lines.push(section('Meshes', stats.meshCount, meshSummary, stats.meshes, renderMesh, opts));

  // Materials
  const matAlphaModes = stats.materials?.map(m => m.alphaMode) || [];
  const allOpaque = matAlphaModes.every(a => a === 'OPAQUE');
  const doubleSidedCount = stats.materials?.filter(m => m.doubleSided).length || 0;
  const matSummary = [
    allOpaque ? 'all OPAQUE' : `${matAlphaModes.filter(a => a === 'OPAQUE').length} OPAQUE`,
    doubleSidedCount > 0 ? `${doubleSidedCount} double-sided` : null,
  ].filter(Boolean).join(', ');
  lines.push(section('Materials', stats.materialCount, matSummary || null, stats.materials, renderMaterial, opts));

  // Textures
  lines.push(section('Textures', stats.textureCount, null, stats.textures, renderTexture, opts));

  // Cameras
  lines.push(section('Cameras', stats.cameraCount, null, stats.cameras, renderCamera, opts));

  // Lights
  lines.push(section('Lights', stats.lightCount, null, stats.lights, renderLight, opts));

  // Animations
  lines.push(section('Animations', stats.animationCount, null, stats.animations, renderAnimation, opts));

  // Morph targets + bones
  if (stats.morphTargetCount > 0) {
    lines.push(`${label('Morph targets')}${stats.morphTargetCount}`);
  }
  if (stats.boneCount > 0) {
    lines.push(`${label('Bones')}${stats.boneCount}`);
  }

  // Bounds
  lines.push('');
  const fmt = (a) => a.map(v => v.toFixed(3)).join(', ');
  lines.push(`${label('Bounds')}(${fmt(stats.bounds.min)}) → (${fmt(stats.bounds.max)})`);
  lines.push(`${label('Size')}${fmt(stats.bounds.size)}`);
  lines.push(`${label('Center')}${fmt(stats.bounds.center)}`);

  // State
  const stateParts = [];
  if (stats.state.autoCentered) stateParts.push(`auto-centered${stats.state.autoScaleRadius ? ` (radius ${stats.state.autoScaleRadius})` : ''}`);
  if (stats.state.autoScaled) stateParts.push('auto-scaled');
  if (stats.state.geometriesCentered) stateParts.push('geometries centered');
  if (stateParts.length) lines.push(`${label('State')}${stateParts.join(', ')}`);

  // Viewer config
  if (stats.hasViewerConfig) {
    const pluginInfo = stats.viewerConfigPlugins?.length
      ? ` (${stats.viewerConfigPlugins.length} plugins: ${stats.viewerConfigPlugins.join(', ')})`
      : '';
    lines.push(`${label('Viewer config')}yes${pluginInfo}`);
  }

  lines.push('');
  return lines.join('\n');
}

// ─── Scene tree ──────────────────────────────────────────────────────────────

function countDescendants(obj) {
  let count = 0;
  obj.children?.forEach(c => { count += 1 + countDescendants(c); });
  return count;
}

function nodeLabel(obj) {
  const parts = [obj.name || obj.type || 'Object3D'];
  if (obj.isMesh) {
    const v = obj.geometry?.attributes?.position?.count ?? 0;
    parts.push(`[Mesh ${v}v]`);
    if (obj.material?.name) parts.push(`<${obj.material.name}>`);
  } else if (obj.isPerspectiveCamera) {
    parts.push(`[PerspectiveCamera fov=${obj.fov}]`);
  } else if (obj.isOrthographicCamera) {
    parts.push('[OrthographicCamera]');
  } else if (obj.isLight) {
    parts.push(`[${obj.type} intensity=${obj.intensity}]`);
  } else if (obj.isBone) {
    parts.push('[Bone]');
  } else if (obj.type && obj.type !== 'Object3D' && obj.type !== 'Group') {
    parts.push(`[${obj.type}]`);
  }
  return parts.join(' ');
}

/**
 * Render a scene tree with box-drawing characters.
 */
export function formatSceneTree(root, { maxDepth = 3 } = {}) {
  const lines = ['\nScene tree:'];

  function walk(obj, prefix, isLast, depth) {
    const connector = depth === 0 ? '' : (isLast ? '└─ ' : '├─ ');
    lines.push(prefix + connector + nodeLabel(obj));

    if (depth >= maxDepth && obj.children?.length > 0) {
      const desc = countDescendants(obj);
      const childPrefix = prefix + (depth === 0 ? '' : (isLast ? '   ' : '│  '));
      lines.push(childPrefix + `   ... (${desc} descendants)`);
      return;
    }

    const children = obj.children || [];
    for (let i = 0; i < children.length; i++) {
      const childPrefix = prefix + (depth === 0 ? '' : (isLast ? '   ' : '│  '));
      walk(children[i], childPrefix, i === children.length - 1, depth + 1);
    }
  }

  walk(root, '', true, 0);
  return lines.join('\n');
}
