# In-memory preparation of a scene for Blender's glTF exporter, so the GLB looks like the scene renders
# (imported by blender-export-glb.py; nothing here saves the .blend). Each step logs what it changed (NOTES), in order:
#
# render_settings     the viewport (what the exporter evaluates) at render settings: modifiers on or off as they render,
#                     Subdivision at least level 1 where the render subdivides (render levels can be production-only),
#                     every particle (display amount 100%) and every child the render shows, hair at its render steps.
# to_meshes           curves, text, surfaces and metaballs that render, as mesh objects.
# hair_to_mesh        hair strands (glTF has no curves; the exporter writes no hair) as ribbon meshes, one strand wide
#                     (Diameter Root to Tip x Radius Scale), across the strand and the emitter's surface, with the
#                     surface's normal at the root; the strand's Intercept, Random and the emitter's colour attributes at
#                     the root are written on the ribbon for the hair material. --hair-strands N keeps N of them, evenly
#                     picked and as much wider, when every strand doesn't fit the upload limit.
# apply_modifiers     modifiers applied once per distinct result and the mesh shared by every object and instance with
#                     that result: the exporter evaluates and copies the mesh for each (20,000 pebble copies in the
#                     Barcelona Pavillion). Skinned objects, particle emitters and Geometry Nodes that make instances
#                     are left to the exporter.
# convert_area_lights area lights (glTF has none) as spot lights of the same on-axis intensity, colour and spread, and as
#                     one-sided emissive planes where Cycles shows them to the camera; emissive objects the camera
#                     doesn't see (reflector cards, window portals) as spot lights of the power they emit, the object
#                     left out like every object the camera doesn't see.
# convert_materials   every material as a Principled BSDF (below).
#
# Materials: the exporter maps a Principled BSDF whose inputs are constants or image textures on a UV map
# (https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html#materials); for anything else the
# manual says to bake. Each material's surface shader is read into Principled parameters:
#   Principled BSDF            its own inputs
#   Diffuse                    base colour, roughness 1, no specular
#   Glossy (Anisotropic)       metal: base colour = glossy colour, roughness
#   Mix (Diffuse, Glossy)      an achromatic glossy is a dielectric: base = diffuse colour, roughness = glossy
#                              roughness, IOR from the reflectance at normal incidence (factor x glossy brightness;
#                              Fresnel or Layer Weight factors keep IOR 1.5); a coloured glossy mixes in as metallic
#   Mix / Add (others)         each parameter mixed by the factor (emission added)
#   Glass, Refraction          transmission 1, IOR, roughness
#   Transparent, Holdout       alpha (mixed by the factor); a tinted Transparent: its tint, opacity 1 - its brightness
#   Emission, Background, a colour on a shader socket    emission colour x strength
#   EEVEE Shader to RGB        toon shading reads a diffuse surface's lit colour (no Cycles form): the mesh's direct
#                              light baked first (Cycles DIFFUSE pass, no colour) and the node read as it x the colour
#   Translucent, Subsurface, Sheen, Toon, Hair, Principled Hair (melanin to colour, from Cycles)    base colour
#   Specular BSDF (EEVEE)      base colour, roughness, emission, alpha = 1 - transparency
# and the material's Displacement node (bump) joins its normal. Light Path outputs read as for a camera ray. A
# parameter that is a constant is set on a new Principled BSDF; an image texture on a UV map every mesh of the material
# has, or a tangent Normal Map of one, is linked as it is (the exporter keeps the image); anything else (procedural
# textures, colour ramps, mixes, other coordinates, a mesh without that UV map) is baked with Cycles on the CPU to an
# image on a new UV map ("bake", Smart UV Project) and linked: base colour (JPEG, sRGB), roughness, metallic, alpha,
# transmission (PNG, non-colour), emission (normalised: strength = its maximum), normal (a tangent normal map baked from
# the shading normal: bump, normal maps, displacement); IOR and specular, factors only in glTF, as their average.
# Baked images are sized by the texel density the camera gives at the object (a texel per pixel of the render x the bake
# scale, power of two, 16 to 2048), on the mesh's own UV map when its faces lie inside 0..1 without overlapping, else
# on a new one. --bake-scale (0.5, 0.25) when the GLB doesn't fit the upload limit at 1. A material used by several meshes that bake gets a copy per mesh. Ribbon meshes (hair) bake their
# base colour to their vertices (COLOR_0) and the rest as averages. Images missing from the file read as nothing (not
# Cycles' magenta).
#
# world_hdr renders the world to an equirectangular HDR, as it lights the scene (glTF has no environment).
import math
import os

import bpy
import numpy as np

NOTES = []
BAKE_SCALE = 1.0  # texels per render pixel (prepare's bake_scale: halved when the GLB doesn't fit the upload limit)


def note(text):
    NOTES.append(text)
    print('prepare:', text)


# ---------------------------------------------------------------------------------------------------------------------
# node graph: links through reroutes, muted nodes and node groups

def _link_of(sock):
    for link in sock.links:
        if link.is_valid and not link.is_muted:
            return link
    return None


def follow(sock, path):
    """The output socket an input socket reads, through reroutes, muted nodes and groups: (out, path) or None.
    path: the group nodes from the material's tree down to the tree that holds the socket."""
    for _ in range(256):
        link = _link_of(sock) if sock.is_linked else None
        if link is None:
            return None
        node, out = link.from_node, link.from_socket
        if node.type == 'REROUTE':
            sock = node.inputs[0]
            continue
        if node.mute:
            internal = next((l for l in node.internal_links if l.to_socket == out), None)
            if internal is None:
                return None
            sock = internal.from_socket
            continue
        if node.type == 'GROUP_INPUT':
            if not path:
                return None
            group = path[-1]
            sock = next((s for s in group.inputs if s.identifier == out.identifier), None)
            if sock is None:
                return None
            path = path[:-1]
            continue
        if node.type == 'GROUP' and node.node_tree:
            group_out = next((n for n in node.node_tree.nodes if n.type == 'GROUP_OUTPUT' and n.is_active_output), None) \
                or next((n for n in node.node_tree.nodes if n.type == 'GROUP_OUTPUT'), None)
            if group_out is None:
                return None
            sock = next((s for s in group_out.inputs if s.identifier == out.identifier), None)
            if sock is None:
                return None
            path = path + [node]
            continue
        return out, path
    return None


def default_of(sock):
    v = getattr(sock, 'default_value', None)
    if v is None:
        return None
    try:
        return tuple(v)
    except TypeError:
        return float(v)


# value expressions: ('c', value) | ('s', out_socket, path) | ('mix', f, a, b) | ('mul', a, b) | ('add', a, b) | ('inv', a)
def const(v):
    return ('c', v)


LIGHT_PATH_CONST = {'Is Camera Ray': 1.0, 'Is Shadow Ray': 0.0, 'Is Diffuse Ray': 0.0, 'Is Glossy Ray': 0.0,
                    'Is Singular Ray': 0.0, 'Is Reflection Ray': 0.0, 'Is Transmission Ray': 0.0,
                    'Is Volume Scatter Ray': 0.0, 'Ray Length': 0.0, 'Ray Depth': 0.0, 'Diffuse Depth': 0.0,
                    'Glossy Depth': 0.0, 'Transparent Depth': 0.0, 'Transmission Depth': 0.0}


def value(sock, path):
    r = follow(sock, path)
    if r is None:
        return const(default_of(sock))
    out, p = r
    n = out.node
    if n.type == 'LIGHT_PATH':  # the camera's view of the surface
        return const(LIGHT_PATH_CONST.get(out.name, 0.0))
    if n.type in ('RGB', 'VALUE'):
        return const(default_of(out))
    return ('s', out, p)


def is_const(e):
    return e[0] == 'c'


def gray(v):
    if isinstance(v, tuple):
        return sum(v[:3]) / 3
    return float(v)


def as_color(v):
    if isinstance(v, tuple):
        return tuple(v[:3]) + (1.0,)
    return (float(v),) * 3 + (1.0,)


def emix(f, a, b):
    if is_const(f):
        fv = gray(f[1])
        if fv <= 0:
            return a
        if fv >= 1:
            return b
        if is_const(a) and is_const(b):
            if isinstance(a[1], tuple) or isinstance(b[1], tuple):
                ca, cb = as_color(a[1]), as_color(b[1])
                return const(tuple(ca[i] * (1 - fv) + cb[i] * fv for i in range(4)))
            return const(a[1] * (1 - fv) + b[1] * fv)
    return ('mix', f, a, b)


def emul(a, b):
    if is_const(a) and is_const(b):
        if isinstance(a[1], tuple) or isinstance(b[1], tuple):
            ca, cb = as_color(a[1]), as_color(b[1])
            return const(tuple(ca[i] * cb[i] for i in range(3)) + (1.0,))
        return const(a[1] * b[1])
    if is_const(b) and not isinstance(b[1], tuple) and b[1] == 1.0:
        return a
    if is_const(a) and not isinstance(a[1], tuple) and a[1] == 1.0:
        return b
    if (is_const(a) and gray(a[1]) == 0 and not isinstance(a[1], tuple)) or (is_const(b) and not isinstance(b[1], tuple) and b[1] == 0):
        return const(0.0)
    return ('mul', a, b)


def eadd(a, b):
    if is_const(a) and is_const(b):
        if isinstance(a[1], tuple) or isinstance(b[1], tuple):
            ca, cb = as_color(a[1]), as_color(b[1])
            return const(tuple(ca[i] + cb[i] for i in range(3)) + (1.0,))
        return const(a[1] + b[1])
    if is_const(a) and gray(a[1]) == 0:
        return b
    if is_const(b) and gray(b[1]) == 0:
        return a
    return ('add', a, b)


def einv(a):
    if is_const(a):
        return const(1.0 - gray(a[1]))
    return ('inv', a)


def upstream_types(out, path, limit=200):
    """Node types feeding an output socket (through groups)."""
    seen, types, stack = set(), set(), [(out.node, path)]
    while stack and len(seen) < limit:
        node, p = stack.pop()
        key = (id(node.id_data), node.name, tuple(g.name for g in p))
        if key in seen:
            continue
        seen.add(key)
        types.add('GLB_LIT' if node.name.startswith('glb lit') else node.type)
        for s in node.inputs:
            r = follow(s, p)
            if r:
                stack.append((r[0].node, r[1]))
    return types


# ---------------------------------------------------------------------------------------------------------------------
# surface shaders as Principled parameters

BLACK = (0.0, 0.0, 0.0, 1.0)
DEFAULTS = {'base': const(BLACK), 'metallic': const(0.0), 'roughness': const(1.0), 'specular': const(0.0),
            'ior': const(1.5), 'alpha': const(1.0), 'emission': const(BLACK), 'transmission': const(0.0),
            'coat': const(0.0), 'coat_roughness': const(0.03)}
CORE = ('base', 'metallic', 'roughness', 'specular', 'ior', 'alpha', 'emission', 'transmission', 'coat', 'coat_roughness')


def has_specular(c):
    """A closure with its own specular layer (a Principled BSDF, a dielectric already), not a plain diffuse."""
    sp = c.get('specular')
    return sp is None and 'principled' in c or (sp is not None and not (is_const(sp) and gray(sp[1]) == 0))


def as_coat(d, g, weight):
    """A glossy layer over a surface that has its own specular: the coat (KHR_materials_clearcoat), its weight the
    glossy colour's brightness x the layer's weight, its roughness the glossy roughness."""
    r = dict(d)
    r['coat'] = emul(g['base'], weight)
    r['coat_roughness'] = g['roughness']
    r['normal'] = d.get('normal') or g.get('normal')
    return r


def closure(sock, path, unknown):
    r = follow(sock, path)
    if r is None:
        return {'black': True}
    out, p = r
    n = out.node
    t = n.bl_idname
    if out.type != 'SHADER':  # a colour on a shader socket: Blender makes it an emission
        return {'emission': ('s', out, p), 'base': const(BLACK), 'specular': const(0.0)}

    def I(name, default=None):
        s = n.inputs.get(name)
        return value(s, p) if s is not None else const(default)

    def normal(name='Normal'):
        s = n.inputs.get(name)
        return value(s, p) if s is not None and s.is_linked else None

    if t == 'ShaderNodeBsdfPrincipled':
        c = {'base': I('Base Color'), 'metallic': I('Metallic'), 'roughness': I('Roughness'), 'ior': I('IOR'),
             'alpha': I('Alpha'), 'specular': I('Specular IOR Level'), 'transmission': I('Transmission Weight'),
             'emission': emul(I('Emission Color'), I('Emission Strength')), 'normal': normal(), 'principled': n,
             'principled_path': p, 'coat': I('Coat Weight', 0.0), 'coat_roughness': I('Coat Roughness', 0.03)}
        return c
    if t == 'ShaderNodeBsdfDiffuse':
        return {'base': I('Color'), 'metallic': const(0.0), 'roughness': const(1.0), 'specular': const(0.0), 'normal': normal()}
    if t == 'ShaderNodeBsdfAnisotropic':  # the Glossy BSDF
        return {'base': I('Color'), 'metallic': const(1.0), 'roughness': I('Roughness'), 'normal': normal(), 'glossy': True}
    if t in ('ShaderNodeBsdfGlass', 'ShaderNodeBsdfRefraction'):
        return {'base': I('Color'), 'metallic': const(0.0), 'roughness': I('Roughness'), 'ior': I('IOR'),
                'transmission': const(1.0), 'specular': const(0.5), 'normal': normal()}
    if t == 'ShaderNodeHoldout':
        return {'transparent': True}
    if t == 'ShaderNodeBsdfTransparent':
        c = I('Color')
        if is_const(c) and gray(c[1]) >= 0.99:
            return {'transparent': True}
        # a tinted see-through surface (a colour filter): blended over what is behind it, its tint as the colour and
        # opacity 1 - its brightness (glTF's transmission would be the exact form, but three.js shows the background
        # through a transmissive surface as black; a filter brighter than white has no form)
        return {'base': c, 'alpha': einv(c), 'roughness': const(1.0), 'metallic': const(0.0), 'specular': const(0.0)}
    if t in ('ShaderNodeEmission', 'ShaderNodeBackground'):
        return {'emission': emul(I('Color'), I('Strength')), 'base': const(BLACK), 'specular': const(0.0)}
    if t in ('ShaderNodeBsdfTranslucent', 'ShaderNodeSubsurfaceScattering', 'ShaderNodeBsdfSheen', 'ShaderNodeBsdfToon',
             'ShaderNodeBsdfHair', 'ShaderNodeBsdfRayPortal'):
        return {'base': I('Color', (0.8, 0.8, 0.8, 1.0)), 'metallic': const(0.0), 'roughness': const(1.0 if t != 'ShaderNodeBsdfHair' else 0.4),
                'specular': const(0.0 if t != 'ShaderNodeBsdfHair' else 0.5), 'normal': normal()}
    if t == 'ShaderNodeBsdfHairPrincipled':
        return {'base': hair_color(n), 'metallic': const(0.0), 'roughness': I('Roughness', 0.3), 'specular': const(0.5)}
    if t == 'ShaderNodeEeveeSpecular':
        spec = I('Specular')
        return {'base': I('Base Color'), 'metallic': const(0.0), 'roughness': I('Roughness'),
                'specular': const(min(1.0, gray(spec[1]) / 0.08)) if is_const(spec) else const(0.5),
                'emission': I('Emissive Color'), 'alpha': einv(I('Transparency')), 'normal': normal()}
    if t == 'ShaderNodeMixShader':
        f = value(n.inputs[0], p)
        a = closure(n.inputs[1], p, unknown)
        b = closure(n.inputs[2], p, unknown)
        viewdep = not is_const(f) and bool(upstream_types(f[1], f[2]) & {'FRESNEL', 'LAYER_WEIGHT'})
        return cmix(f, a, b, viewdep)
    if t == 'ShaderNodeAddShader':
        a = closure(n.inputs[0], p, unknown)
        b = closure(n.inputs[1], p, unknown)
        return cadd(a, b)
    unknown.add(t)
    return {'black': True}


def hair_color(node):
    """Principled Hair BSDF's colour: Direct Coloring is its Color; the other parametrisations are absorption
    coefficients, shown as the colour of a strand of their absorption (Cycles' principled_hair: melanin)."""
    if node.parametrization == 'COLOR':
        return value(node.inputs['Color'], [])
    if node.parametrization == 'ABSORPTION':
        s = default_of(node.inputs['Absorption Coefficient'])
    else:  # MELANIN, ported from Cycles svm_node_principled_hair: sigma from melanin and pheomelanin
        m = default_of(node.inputs['Melanin'])
        red = default_of(node.inputs['Melanin Redness'])
        tint = default_of(node.inputs['Tint'])
        melanin_qty = -math.log(max(1.0 - m, 0.0001))
        eu, pheo = melanin_qty * (1 - red), melanin_qty * red
        s = [eu * a + pheo * b for a, b in zip((0.506, 0.841, 1.653), (0.343, 0.733, 1.924))]
        # the tint as absorption (Cycles: sigma_from_reflectance(tint, radial_roughness)), roughly -log(tint)
        s = [si + -math.log(max(ti, 0.001)) * 0.25 for si, ti in zip(s, tint[:3])]
    return const(tuple(math.exp(-si) for si in s[:3]) + (1.0,))


def lum(e):
    return gray(e[1]) if is_const(e) else 0.8


def chromatic(e):
    if not is_const(e) or not isinstance(e[1], tuple):
        return False
    c = e[1][:3]
    return max(c) - min(c) > 0.15


def ior_from_f0(f0):
    f0 = min(max(f0, 0.0), 0.8)
    r = math.sqrt(f0)
    return min(max((1 + r) / (1 - r), 1.0), 4.0)


def cmix(f, a, b, viewdep):
    if a.get('transparent'):
        r = {k: v for k, v in b.items() if k != 'transparent'}
        r['alpha'] = emul(r.get('alpha', const(1.0)), f)
        return r
    if b.get('transparent'):
        r = {k: v for k, v in a.items() if k != 'transparent'}
        r['alpha'] = emul(r.get('alpha', const(1.0)), einv(f))
        return r
    # a glossy layer over a non-metal: a dielectric (see the header); over a surface with its own specular, a coat
    for d, g, fac in ((a, b, f), (b, a, einv(f))):
        if g.get('glossy') and not d.get('glossy') and not d.get('black') and not chromatic(g['base']):
            if has_specular(d):
                return as_coat(d, g, fac)
            r = dict(d)
            r['roughness'] = g['roughness']
            r['metallic'] = d.get('metallic', const(0.0))
            r['specular'] = const(0.5)
            tr = d.get('transmission', const(0.0))
            if not viewdep and is_const(tr) and gray(tr[1]) == 0:
                r['ior'] = const(ior_from_f0((gray(fac[1]) if is_const(fac) else 0.5) * lum(g['base'])))
            r['normal'] = d.get('normal') or g.get('normal')
            return r
    if a.get('black') and b.get('black'):
        return {'black': True}
    r = {}
    for k in CORE:
        if k in a or k in b or (k == 'base'):
            va = a.get(k, DEFAULTS[k]) if not a.get('black') else DEFAULTS[k]
            vb = b.get(k, DEFAULTS[k]) if not b.get('black') else DEFAULTS[k]
            if k == 'alpha':  # an empty side doesn't make the other transparent
                va = a.get(k, const(1.0))
                vb = b.get(k, const(1.0))
            r[k] = emix(f, va, vb)
    r['normal'] = a.get('normal') or b.get('normal')
    if a.get('glossy') and b.get('glossy'):
        r['glossy'] = True
    return r


def cadd(a, b):
    if a.get('black'):
        return b
    if b.get('black'):
        return a
    # an emission added to a surface
    for e, s in ((a, b), (b, a)):
        if set(e) <= {'emission', 'base', 'specular'} and gray(e.get('base', const(BLACK))[1] if is_const(e.get('base', const(BLACK))) else 1) == 0:
            r = dict(s)
            r['emission'] = eadd(s.get('emission', const(BLACK)), e['emission'])
            return r
    for d, g in ((a, b), (b, a)):
        if g.get('glossy') and not d.get('glossy') and not chromatic(g['base']):
            if has_specular(d):
                return as_coat(d, g, const(1.0))
            r = dict(d)
            r['roughness'] = g['roughness']
            r['specular'] = const(0.5)
            r['ior'] = const(ior_from_f0(lum(g['base'])))
            r['normal'] = d.get('normal') or g.get('normal')
            return r
    r = {}
    for k in CORE:
        va, vb = a.get(k, DEFAULTS[k]), b.get(k, DEFAULTS[k])
        if k in ('base', 'emission'):
            r[k] = eadd(va, vb)
        elif k == 'alpha':
            r[k] = a.get(k, const(1.0)) if k in a else b.get(k, const(1.0))
        else:
            r[k] = emix(const(0.5), va, vb)
    r['normal'] = a.get('normal') or b.get('normal')
    return r


# ---------------------------------------------------------------------------------------------------------------------
# expressions as nodes in the material's own tree (sockets inside node groups are exposed as new group outputs)

EXPOSED = {}
SOCKET_TYPES = {'RGBA': 'NodeSocketColor', 'VALUE': 'NodeSocketFloat', 'VECTOR': 'NodeSocketVector',
                'INT': 'NodeSocketFloat', 'BOOLEAN': 'NodeSocketFloat'}


def lift(out, path):
    while path:
        group = path[-1]
        tree = group.node_tree
        key = (tree.name, out.node.name, out.identifier)
        ident = EXPOSED.get(key)
        if ident is None:
            group_out = next((n for n in tree.nodes if n.type == 'GROUP_OUTPUT' and n.is_active_output), None) \
                or next((n for n in tree.nodes if n.type == 'GROUP_OUTPUT'), None)
            item = tree.interface.new_socket(name='glb ' + out.name, in_out='OUTPUT',
                                             socket_type=SOCKET_TYPES.get(out.type, 'NodeSocketFloat'))
            ident = item.identifier
            tree.links.new(out, next(s for s in group_out.inputs if s.identifier == ident))
            EXPOSED[key] = ident
        out = next(s for s in group.outputs if s.identifier == ident)
        path = path[:-1]
    return out


class Nodes:
    """Builds the nodes of value expressions in a material's tree."""

    def __init__(self, tree):
        self.tree = tree
        self.x = -2400

    def new(self, kind, **props):
        n = self.tree.nodes.new(kind)
        n.location = (self.x, -1200)
        self.x += 30
        n.label = 'glb'
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def sock(self, e, kind):
        """('c', value) or ('s', socket) for an expression; kind: color or float."""
        t = e[0]
        if t == 'c':
            return e
        if t == 's':
            return ('s', lift(e[1], e[2]))
        if t == 'mix':
            f, a, b = self.sock(e[1], 'float'), self.sock(e[2], kind), self.sock(e[3], kind)
            n = self.new('ShaderNodeMix', data_type='RGBA' if kind == 'color' else 'FLOAT')
            ia, ib, o = (6, 7, 2) if kind == 'color' else (2, 3, 0)
            self.put(n.inputs[0], f, 'float')
            self.put(n.inputs[ia], a, kind)
            self.put(n.inputs[ib], b, kind)
            return ('s', n.outputs[o])
        if t in ('mul', 'add'):
            a, b = self.sock(e[1], kind), self.sock(e[2], kind)
            if kind == 'color':
                n = self.new('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY' if t == 'mul' else 'ADD')
                n.inputs[0].default_value = 1.0
                self.put(n.inputs[6], a, kind)
                self.put(n.inputs[7], b, kind)
                return ('s', n.outputs[2])
            n = self.new('ShaderNodeMath', operation='MULTIPLY' if t == 'mul' else 'ADD')
            self.put(n.inputs[0], a, kind)
            self.put(n.inputs[1], b, kind)
            return ('s', n.outputs[0])
        if t == 'inv':
            a = self.sock(e[1], 'float')
            n = self.new('ShaderNodeMath', operation='SUBTRACT')
            n.inputs[0].default_value = 1.0
            self.put(n.inputs[1], a, 'float')
            return ('s', n.outputs[0])
        raise ValueError(e)

    def put(self, inp, s, kind):
        if s[0] == 's':
            self.tree.links.new(s[1], inp)
        else:
            v = s[1]
            if inp.type == 'RGBA':
                inp.default_value = as_color(v)
            elif inp.type == 'VECTOR':
                inp.default_value = v[:3] if isinstance(v, tuple) else (v, v, v)
            else:
                inp.default_value = gray(v)


# ---------------------------------------------------------------------------------------------------------------------
# what the exporter keeps as it is: an image texture on a UV map every mesh of the material has

def image_ok(img):
    if img is None:
        return False
    if img.packed_file or img.source in ('GENERATED', 'VIEWER'):
        return True
    return os.path.exists(bpy.path.abspath(img.filepath, library=img.library))


def image_uv(node):
    """The UV map an image node reads ('' = the render one), or None when it reads other coordinates."""
    r = follow(node.inputs['Vector'], [])
    if r is None:
        return ''
    out, p = r
    if p:
        return None
    n = out.node
    if n.type == 'MAPPING':
        if any(s.is_linked for s in n.inputs[1:]) or n.vector_type not in ('POINT', 'TEXTURE'):
            return None
        rot = n.inputs['Rotation'].default_value
        if abs(rot[0]) > 1e-6 or abs(rot[1]) > 1e-6:
            return None
        r = follow(n.inputs['Vector'], [])
        if r is None or r[1]:
            return None
        out, n = r[0], r[0].node
    if n.type == 'UVMAP':
        return n.uv_map
    if n.type == 'TEX_COORD' and out.name == 'UV':
        return ''
    return None


def meshes_have_uv(meshes, uv):
    for me in meshes:
        if not me.uv_layers or (uv and uv not in me.uv_layers):
            return False
    return True


def direct_image(e, kind, meshes):
    if e[0] != 's' or e[2]:
        return None
    out = e[1]
    n = out.node
    if n.type != 'TEX_IMAGE' or not image_ok(n.image) or n.projection != 'FLAT' or n.image.source not in ('FILE', 'GENERATED'):
        return None
    if out.name != ('Alpha' if kind == 'alpha' else 'Color'):
        return None
    uv = image_uv(n)
    if uv is None or not meshes_have_uv(meshes, uv):
        return None
    return n


def direct_normal(e, meshes):
    if e[0] != 's' or e[2]:
        return None
    n = e[1].node
    if n.type != 'NORMAL_MAP' or n.space != 'TANGENT' or n.inputs['Strength'].is_linked:
        return None
    img = direct_image(value(n.inputs['Color'], []), 'color', meshes)
    if img is None:
        return None
    if n.uv_map and image_uv(img) not in ('', n.uv_map):
        return None
    return n


# ---------------------------------------------------------------------------------------------------------------------
# materials

PRINCIPLED_INPUT = {'base': 'Base Color', 'metallic': 'Metallic', 'roughness': 'Roughness', 'ior': 'IOR',
                    'alpha': 'Alpha', 'specular': 'Specular IOR Level', 'transmission': 'Transmission Weight',
                    'emission': 'Emission Color', 'coat': 'Coat Weight', 'coat_roughness': 'Coat Roughness'}
KIND = {'base': 'color', 'emission': 'color', 'alpha': 'alpha'}
PRINCIPLED_DEFAULT = {'base': const((0.8, 0.8, 0.8, 1.0)), 'metallic': const(0.0), 'roughness': const(0.5),
                      'specular': const(0.5), 'ior': const(1.5), 'alpha': const(1.0), 'emission': const(BLACK),
                      'transmission': const(0.0), 'coat': const(0.0), 'coat_roughness': const(0.03)}
# inputs of an original Principled BSDF carried over as they are (the exporter maps them: clearcoat, sheen, specular, ...)
PRINCIPLED_EXTRA = ('Coat IOR', 'Coat Tint', 'Coat Normal', 'Sheen Weight',
                    'Sheen Roughness', 'Sheen Tint', 'Specular Tint', 'Anisotropic', 'Anisotropic Rotation',
                    'Subsurface Weight', 'Subsurface Radius', 'Subsurface Scale', 'Thin Film Thickness', 'Thin Film IOR')


def output_node(tree):
    outs = [n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL']
    for target in ('CYCLES', 'ALL', 'EEVEE'):
        for n in outs:
            if n.is_active_output and n.target == target:
                return n
    return next((n for n in outs if n.is_active_output), outs[0] if outs else None)


def analyse(mat, meshes):
    """The Principled parameters of a material and how each reaches the GLB: ('const'|'direct'|'bake', ...)."""
    tree = mat.node_tree
    out = output_node(tree)
    if out is None:
        return None
    unknown = set()
    c = closure(out.inputs['Surface'], [], unknown)
    params = {}
    if c.get('black'):
        c = {'base': const(BLACK), 'specular': const(0.0), 'roughness': const(1.0)}
    if c.get('transparent'):
        c = {'alpha': const(0.0)}
    for k in PRINCIPLED_INPUT:
        params[k] = c.get(k, PRINCIPLED_DEFAULT[k])
    normal = c.get('normal')
    # the material's displacement as bump (the GLB has no displacement)
    disp = None
    r = follow(out.inputs['Displacement'], [])
    if r and r[0].node.type == 'DISPLACEMENT' and not r[1]:
        disp = r[0].node
    plan = {'unknown': sorted(unknown), 'disp': disp, 'principled': c.get('principled') if not c.get('principled_path') else None, 'how': {}}
    for k, e in params.items():
        kind = KIND.get(k, 'float')
        if is_const(e):
            plan['how'][k] = ('const', e[1])
        elif direct_image(e, kind, meshes):
            plan['how'][k] = ('direct', e)
        else:
            plan['how'][k] = ('bake', e)
    if disp is not None:
        plan['how']['normal'] = ('bake', normal)
    elif normal is None or (is_const(normal)):
        plan['how']['normal'] = None
    elif direct_normal(normal, meshes):
        plan['how']['normal'] = ('direct', normal)
    else:
        plan['how']['normal'] = ('bake', normal)
    # nothing to change: the exporter maps the material as it is
    p = plan['principled']
    plan['keep'] = p is not None and disp is None and follow(out.inputs['Surface'], [])[0].node == p and \
        all(h is None or h[0] != 'bake' for h in plan['how'].values())
    return plan


def needs_bake(plan):
    return plan is not None and not plan['keep'] and any(h is not None and h[0] == 'bake' for h in plan['how'].values())


def valid_const(k, v):
    """A constant in glTF's range: factors 0..1 (a Glossy roughness of 2 is 1); an IOR under 1 (glass seen from
    inside, as some files set it) as its inverse, the same interface from the other side."""
    if k in ('metallic', 'roughness', 'alpha', 'transmission', 'coat', 'coat_roughness'):
        return min(max(gray(v), 0.0), 1.0)
    if k == 'ior':
        v = gray(v)
        return 1.0 / v if 0 < v < 1 else max(v, 1.0)
    return v


def rebuild(mat, plan, jobs, size, vertex_mesh=None, uv_name='bake'):
    """A new Principled BSDF on the material's output, its inputs constants, the images the exporter keeps, or images
    to bake (jobs)."""
    tree = mat.node_tree
    out = output_node(tree)
    nodes = Nodes(tree)
    P = nodes.new('ShaderNodeBsdfPrincipled')
    P.name = 'glb Principled'
    old = plan['principled']
    if old is not None:  # what the exporter maps besides the core inputs
        for name in PRINCIPLED_EXTRA:
            s, d = old.inputs.get(name), P.inputs.get(name)
            if s is None or d is None:
                continue
            r = follow(s, [])
            if r and not r[1]:
                tree.links.new(r[0], d)
            elif hasattr(s, 'default_value'):
                d.default_value = s.default_value
    emission_strength = 1.0
    for k, h in plan['how'].items():
        if h is None:
            continue
        kind = KIND.get(k, 'float')
        if k == 'normal' and vertex_mesh is not None:  # strands keep their own normals
            continue
        if k == 'normal':
            if h[0] == 'direct':
                tree.links.new(h[1][1].node.outputs['Normal'], P.inputs['Normal'])
                continue
            src = nodes.sock(h[1], 'vector') if h[1] is not None else None
            if plan['disp'] is not None:  # displacement as bump on top of the shading normal
                d = plan['disp']
                bump = nodes.new('ShaderNodeBump')
                hs = nodes.sock(value(d.inputs['Height'], []), 'float')
                nodes.put(bump.inputs['Height'], hs, 'float')
                bump.inputs['Distance'].default_value = d.inputs['Scale'].default_value if not d.inputs['Scale'].is_linked else 0.1
                if src is not None and src[0] == 's':
                    tree.links.new(src[1], bump.inputs['Normal'])
                src = ('s', bump.outputs['Normal'])
            img = bake_target(nodes, mat, 'normal', size, P.inputs['Normal'], normal=True, uv_name=uv_name)
            jobs.append({'mat': mat, 'param': 'normal', 'src': src, 'node': img})
            continue
        if h[0] == 'const':
            nodes.put(P.inputs[PRINCIPLED_INPUT[k]], ('c', valid_const(k, h[1])), kind)
        elif h[0] == 'direct':
            tree.links.new(h[1][1], P.inputs[PRINCIPLED_INPUT[k]])
        elif vertex_mesh is not None:  # baked to the mesh's vertices: base colour as COLOR_0, the rest averaged
            src = nodes.sock(h[1], 'color' if kind == 'color' else 'float')
            name = f'glb_{k}'
            if name not in vertex_mesh.color_attributes:
                vertex_mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
            vc = nodes.new('ShaderNodeVertexColor')
            vc.layer_name = name
            dest = P.inputs[PRINCIPLED_INPUT[k]]
            tree.links.new(vc.outputs['Color'], dest)
            jobs.append({'mat': mat, 'param': k, 'src': src, 'node': vc, 'vertex': name, 'mesh': vertex_mesh,
                         'mean': k != 'base'})
        else:
            src = nodes.sock(h[1], 'color' if kind == 'color' else 'float')
            mean = k in ('ior', 'specular')  # glTF has a factor only: the baked value's average
            img = bake_target(nodes, mat, k, 32 if mean else size, P.inputs[PRINCIPLED_INPUT[k]], float_buffer=mean, uv_name=uv_name)
            jobs.append({'mat': mat, 'param': k, 'src': src, 'node': img, 'mean': mean})
    P.inputs['Emission Strength'].default_value = emission_strength
    for s in ('Surface', 'Volume', 'Displacement'):
        for link in list(out.inputs[s].links):
            tree.links.remove(link)
    tree.links.new(P.outputs['BSDF'], out.inputs['Surface'])
    return P


def bake_target(nodes, mat, param, size, dest, normal=False, float_buffer=False, uv_name='bake'):
    color = param in ('base', 'emission')
    # an averaged value keeps alpha, so the texels the bake didn't write (0) stay out of the average
    img = bpy.data.images.new(f'{mat.name} {param}', size, size, alpha=float_buffer, float_buffer=float_buffer or param == 'emission')
    img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    n = nodes.new('ShaderNodeTexImage')
    n.image = img
    n.name = f'glb bake {param}'
    uv = nodes.new('ShaderNodeUVMap')
    uv.uv_map = uv_name
    nodes.tree.links.new(uv.outputs['UV'], n.inputs['Vector'])
    if normal:
        nm = nodes.new('ShaderNodeNormalMap')
        nm.uv_map = uv_name
        nodes.tree.links.new(n.outputs['Color'], nm.inputs['Color'])
        nodes.tree.links.new(nm.outputs['Normal'], dest)
    else:
        nodes.tree.links.new(n.outputs['Color'], dest)
    return n


# ---------------------------------------------------------------------------------------------------------------------
# the scene's objects

def renders(o):
    return not o.hide_render and not all(c.hide_render for c in o.users_collection)


def ops_override(objs):
    o = objs[0]
    return dict(object=o, active_object=o, selected_objects=objs, selected_editable_objects=objs,
                editable_objects=objs, view_layer=bpy.context.view_layer, scene=bpy.context.scene)


class InLayer:
    """Objects that aren't in the view layer (instance sources kept in another scene or an excluded collection),
    linked to the scene's collection while an operator needs them, then unlinked."""

    def __init__(self, objs):
        self.objs = objs
        self.added = []

    def __enter__(self):
        names = {o.name for o in bpy.context.view_layer.objects}
        coll = bpy.context.scene.collection
        for o in self.objs:
            if o.name not in names:
                coll.objects.link(o)
                self.added.append(o)
        bpy.context.view_layer.update()
        self.render = {o.name: o.hide_render for o in self.objs}
        for o in self.objs:
            o.hide_set(False)
            o.hide_viewport = False
            o.hide_render = False  # Cycles bakes only what renders (a Geometry Nodes instance source doesn't itself)
        return self

    def __exit__(self, *a):
        for o in self.objs:
            o.hide_render = self.render[o.name]
        for o in self.added:
            bpy.context.scene.collection.objects.unlink(o)
        bpy.context.view_layer.update()


def make_local(scene):
    """Linked library data (the classroom's assets) made local, so its meshes and materials can change."""
    n = 0
    for coll in (bpy.data.collections, bpy.data.objects, bpy.data.meshes, bpy.data.curves, bpy.data.materials,
                 bpy.data.node_groups, bpy.data.lights):
        for idb in list(coll):
            if idb.library is not None:
                try:
                    idb.make_local()
                    n += 1
                except RuntimeError:
                    pass
    if n:
        note(f'{n} linked library data blocks made local (in memory)')


def instance_sources(scene):
    """Mesh objects that only render as instances (particles, collection instances), with their instance transforms."""
    dg = bpy.context.evaluated_depsgraph_get()
    out = {}
    for inst in dg.object_instances:
        if inst.is_instance and inst.parent and renders(inst.parent.original):
            ob = inst.object.original
            out.setdefault(ob.name, []).append(inst.matrix_world.copy())
    return out


def render_settings(scene):
    """The viewport (what the exporter reads) set to the render's settings: modifiers on or off as they render, every
    particle and child the render shows, hair at its render steps. Subdivision Surface and Multires keep their
    viewport level, at least 1 where the render subdivides: render levels can be production-only (level 6 on one
    plane of the Cube Diorama is 273 MB)."""
    changed = 0
    for o in bpy.data.objects:
        for m in getattr(o, 'modifiers', []):
            if m.show_viewport != m.show_render:
                m.show_viewport = m.show_render
                changed += 1
            if m.type in ('SUBSURF', 'MULTIRES') and m.levels == 0 and m.render_levels > 0:
                m.levels = 1
                changed += 1
    psets = 0
    for s in bpy.data.particles:
        if s.display_percentage != 100:
            s.display_percentage = 100
            psets += 1
        if s.child_type != 'NONE' and s.child_percent != s.rendered_child_count:
            s.child_percent = s.rendered_child_count
            psets += 1
    bpy.context.view_layer.update()
    if changed or psets:
        note(f'render settings in the viewport: {changed} modifier settings, {psets} particle settings')


def to_meshes(scene):
    """Curves, text, surfaces and metaballs that render, as meshes (the exporter converts them too; baking needs meshes)."""
    objs = [o for o in scene.objects if renders(o) and o.type in ('CURVE', 'FONT', 'SURFACE', 'META') and o.name in bpy.context.view_layer.objects]
    done = 0
    for o in objs:
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        if not me.polygons:
            bpy.data.meshes.remove(me)
            continue
        mo = bpy.data.objects.new(o.name + ' mesh', me)
        mo.matrix_world = o.matrix_world
        for c in o.users_collection:
            c.objects.link(mo)
        mo.parent = o.parent
        mo.matrix_world = o.matrix_world
        for i, slot in enumerate(o.material_slots):
            if i < len(me.materials) and slot.material:
                me.materials[i] = slot.material
        for child in o.children:
            mw = child.matrix_world.copy()
            child.parent = mo
            child.matrix_world = mw
        o.hide_render = True
        done += 1
    if done:
        note(f'{done} curve, text, surface or metaball objects as meshes')


def mesh_signature(me):
    import hashlib
    h = hashlib.md5()
    for coll, attr, n in ((me.vertices, 'co', 3), (me.loops, 'vertex_index', 1), (me.polygons, 'material_index', 1)):
        a = np.empty(len(coll) * n, dtype=np.float32 if attr == 'co' else np.int32)
        coll.foreach_get(attr, a)
        h.update(a.tobytes())
    for uv in me.uv_layers:
        a = np.empty(len(me.loops) * 2, dtype=np.float32)
        uv.data.foreach_get('uv', a)
        h.update(uv.name.encode() + a.tobytes())
    h.update(','.join(m.name if m else '' for m in me.materials).encode())
    return h.hexdigest()


def apply_modifiers(scene, keep):
    """Modifiers applied once per distinct result, the meshes shared: the exporter otherwise copies the evaluated mesh
    for every object and every instance that has modifiers (20,000 pebble copies in the Barcelona Pavillion). Objects
    with an Armature modifier (skinned), particle systems, or Geometry Nodes that make instances (keep) are left
    to the exporter."""
    sources = instance_sources(scene)
    objs = [o for o in scene.objects if renders(o)] + [bpy.data.objects[n] for n in sources if n in bpy.data.objects]
    seen, shared, applied = set(), {}, 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.name in seen or o.type != 'MESH' or not o.modifiers or o.name in keep:
            continue
        seen.add(o.name)
        if any(m.type in ('ARMATURE', 'PARTICLE_SYSTEM') for m in o.modifiers):
            continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        sig = mesh_signature(me)
        if sig in shared:
            bpy.data.meshes.remove(me)
            me = shared[sig]
        else:
            shared[sig] = me
        o.modifiers.clear()
        o.data = me
        applied += 1
    bpy.context.view_layer.update()
    if applied:
        note(f'modifiers applied on {applied} objects, {len(shared)} distinct meshes shared by them and their instances')


# ---------------------------------------------------------------------------------------------------------------------
# baking

def texel_size(scene, me, places):
    """Image side for a mesh: its world area at the texel density the camera gives at its nearest place (a texel per
    pixel of the render), a power of two from 16 to 2048."""
    cam = scene.camera
    rx = scene.render.resolution_x * scene.render.resolution_percentage / 100
    a = np.empty(len(me.polygons), dtype=np.float32)
    me.polygons.foreach_get('area', a)
    area = float(a.sum())
    best = 0.0
    for mw in places:
        sc = mw.to_scale()
        s2 = abs(sc[0] * sc[1] * sc[2]) ** (2 / 3)
        if cam is None:
            tpu = rx / 10
        elif cam.data.type == 'ORTHO':
            tpu = rx / cam.data.ortho_scale
        else:
            d = max((cam.matrix_world.translation - mw.translation).length, 0.05)
            tpu = rx / (2 * d * math.tan(cam.data.angle / 2))
        best = max(best, math.sqrt(area * s2 * 1.6) * tpu * BAKE_SCALE)
    side = 16
    while side < best and side < 2048:
        side *= 2
    return side


def bake_uv(me):
    """The UV map a mesh bakes on (unwrap sets it)."""
    return me.get('glb_bake_uv', 'bake')


def uv_layout_ok(o):
    """Whether the mesh's render UV map can take bakes: every face inside 0..1 and none overlapping another
    (Blender's Select Overlap). Baking on it adds no UV map and splits no vertices."""
    me = o.data
    layer = next((l for l in me.uv_layers if l.active_render and not l.name.startswith('.')), None)
    if layer is None or not me.loops:
        return None
    name = layer.name  # (edit mode rebuilds the mesh: layer references go stale)
    uv = np.empty(len(me.loops) * 2, dtype=np.float32)
    layer.data.foreach_get('uv', uv)
    if uv.min() < -1e-4 or uv.max() > 1 + 1e-4:
        return None
    me.uv_layers.active = layer
    ts = bpy.context.scene.tool_settings
    sync = ts.use_uv_select_sync
    ts.use_uv_select_sync = True
    with bpy.context.temp_override(**ops_override([o])):
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.reveal()
        bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.uv.select_overlap()
        bpy.ops.object.mode_set(mode='OBJECT')
    ts.use_uv_select_sync = sync
    sel = np.empty(len(me.polygons), dtype=bool)
    me.polygons.foreach_get('select', sel)
    return name if not sel.any() and name in me.uv_layers else None


def unwrap(objs):
    """A UV map to bake on for each object's mesh: its own render UV map when every face is inside 0..1 and none
    overlap, else a new one, "bake" (Smart UV Project)."""
    done = []
    with InLayer(objs):
        for o in objs:
            me = o.data
            if 'glb_bake_uv' in me:
                continue
            bpy.context.view_layer.objects.active = o
            own = uv_layout_ok(o)
            if own:
                me['glb_bake_uv'] = own
                continue
            me['glb_bake_uv'] = 'bake'
            layer = me.uv_layers.new(name='bake')
            me.uv_layers.active = layer
            bpy.context.view_layer.objects.active = o
            with bpy.context.temp_override(**ops_override([o])):
                bpy.ops.object.mode_set(mode='EDIT')
                if o.mode != 'EDIT':
                    raise RuntimeError(f'{o.name} ({me.name}, library {o.library}, mesh library {me.library}, in layer '
                                       f'{o.name in bpy.context.view_layer.objects}): no edit mode for Smart UV Project')
                bpy.ops.mesh.reveal()
                bpy.ops.mesh.select_all(action='SELECT')
                bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003, scale_to_bounds=False)
                bpy.ops.object.mode_set(mode='OBJECT')
            done.append(me.name)
    if objs:
        note(f'bake UV maps: {len(objs) - len(done)} meshes on their own UV map, {len(done)} on a new one (Smart UV Project)')
    return done


def set_surface(tree, sock_or_none, kind):
    out = output_node(tree)
    for link in list(out.inputs['Surface'].links):
        tree.links.remove(link)
    for link in list(out.inputs['Displacement'].links):
        tree.links.remove(link)
    if kind == 'normal':
        n = tree.nodes.new('ShaderNodeBsdfDiffuse')
        if sock_or_none is not None and sock_or_none[0] == 's':
            tree.links.new(sock_or_none[1], n.inputs['Normal'])
        tree.links.new(n.outputs['BSDF'], out.inputs['Surface'])
        return n
    n = tree.nodes.new('ShaderNodeEmission')
    n.inputs['Strength'].default_value = 1.0
    if sock_or_none is None:
        n.inputs['Color'].default_value = BLACK
    elif sock_or_none[0] == 's':
        tree.links.new(sock_or_none[1], n.inputs['Color'])
    else:
        n.inputs['Color'].default_value = as_color(sock_or_none[1])
    tree.links.new(n.outputs['Emission'], out.inputs['Surface'])
    return n


def run_bakes(scene, jobs, rep):
    """One Cycles bake per parameter for every object that bakes it (rep: mesh name -> object)."""
    if not jobs:
        return
    r = scene.render
    saved = (r.engine, scene.cycles.samples, scene.cycles.device, scene.cycles.use_denoising)
    r.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = False
    r.bake.use_selected_to_active = False
    r.bake.target = 'IMAGE_TEXTURES'
    r.bake.use_clear = True
    r.bake.margin = 8
    r.bake.normal_space = 'TANGENT'
    dummy = bpy.data.images.new('glb bake dummy', 8, 8)
    surfaces = {}  # material -> the socket its output had
    by_param = {}
    for j in jobs:
        by_param.setdefault((j['param'], 'vertex' in j), []).append(j)
    objs = sorted({o.name: o for o in rep.values()}.values(), key=lambda o: o.name)
    with InLayer(objs):
        for (param, vertex), pj in by_param.items():
            r.bake.target = 'VERTEX_COLORS' if vertex else 'IMAGE_TEXTURES'
            mats = {j['mat'].name: j for j in pj}
            baking = [o for o in objs if any(s.material and s.material.name in mats for s in o.material_slots)]
            temp = []
            for o in baking:
                if bake_uv(o.data) in o.data.uv_layers:
                    o.data.uv_layers.active = o.data.uv_layers[bake_uv(o.data)]
                for s in o.material_slots:
                    m = s.material
                    if m is None or not m.use_nodes:
                        continue
                    tree = m.node_tree
                    out = output_node(tree)
                    if m.name not in surfaces:
                        surfaces[m.name] = out.inputs['Surface'].links[0].from_socket if out.inputs['Surface'].is_linked else None
                    j = mats.get(m.name)
                    temp.append((tree, set_surface(tree, j['src'] if j else None, 'normal' if j and param == 'normal' else 'emit')))
                    if j and vertex:
                        o.data.color_attributes.active_color = o.data.color_attributes[j['vertex']]
                    elif j:
                        tree.nodes.active = j['node']
                    elif vertex:
                        pass
                    else:
                        d = tree.nodes.new('ShaderNodeTexImage')
                        d.image = dummy
                        temp.append((tree, d))
                        tree.nodes.active = d
            scene.cycles.samples = 16 if param != 'normal' else 8
            with bpy.context.temp_override(**ops_override(baking)):
                bpy.ops.object.bake(type='NORMAL' if param == 'normal' else 'EMIT', margin=8, use_clear=True)
            note(f'baked {param} for {len(pj)} materials on {len(baking)} objects')
            for tree, n in temp:
                tree.nodes.remove(n)
            for o in baking:
                for s in o.material_slots:
                    m = s.material
                    if m is None or not m.use_nodes or m.name not in surfaces:
                        continue
                    out = output_node(m.node_tree)
                    if not out.inputs['Surface'].is_linked and surfaces[m.name] is not None:
                        m.node_tree.links.new(surfaces[m.name], out.inputs['Surface'])
    bpy.data.images.remove(dummy)
    r.engine, scene.cycles.samples, scene.cycles.device, scene.cycles.use_denoising = saved
    for o in objs:
        layers = o.data.uv_layers
        if layers:
            layers.active_index = next((i for i, l in enumerate(layers) if l.active_render), 0)
    # values baked to vertices that glTF can only hold as a factor: their average
    for j in jobs:
        if 'vertex' not in j:
            continue
        me, name = j['mesh'], j['vertex']
        a = me.color_attributes[name]
        vals = np.empty(len(a.data) * 4, dtype=np.float32)
        a.data.foreach_get('color', vals)
        vals = vals.reshape(-1, 4)
        if j.get('mean'):
            tree = j['mat'].node_tree
            P = tree.nodes.get('glb Principled')
            dest = P.inputs[PRINCIPLED_INPUT[j['param']]]
            for link in list(dest.links):
                tree.links.remove(link)
            avg = vals[:, :3].mean(axis=0)
            if dest.type == 'RGBA':
                dest.default_value = tuple(float(x) for x in avg) + (1.0,)
            else:
                dest.default_value = float(avg.mean())
            tree.nodes.remove(j['node'])
            me.color_attributes.remove(a)
        else:  # glTF's COLOR_0 is 0..1 (a base colour over 1 has no meaning there)
            a.data.foreach_set('color', np.clip(vals, 0.0, 1.0).ravel())
        j['node'] = None
    jobs[:] = [j for j in jobs if j['node'] is not None or 'vertex' not in j]
    # emission baked as float: normalised to 0..1, the strength its maximum
    for j in jobs:
        if j['param'] != 'emission' or j['node'] is None or j.get('mean'):
            continue
        img = j['node'].image
        px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        mx = float(px[:, :3].max())
        P = j['mat'].node_tree.nodes.get('glb Principled')
        if mx <= 1e-6:
            for link in list(P.inputs['Emission Color'].links):
                j['mat'].node_tree.links.remove(link)
            P.inputs['Emission Color'].default_value = BLACK
            continue
        if mx > 1:
            px[:, :3] /= mx
            img.pixels.foreach_set(px.ravel())
            P.inputs['Emission Strength'].default_value = mx
    for j in jobs:
        if j.get('mean') and j['node'] is not None:  # IOR, specular: the average as a constant
            img = j['node'].image
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            tree = j['mat'].node_tree
            P = tree.nodes.get('glb Principled')
            dest = P.inputs[PRINCIPLED_INPUT[j['param']]]
            for link in list(dest.links):
                tree.links.remove(link)
            px = px.reshape(-1, 4)
            baked = px[px[:, 3] > 0, 0] if (px[:, 3] > 0).any() else px[:, 0]  # the texels the bake wrote
            v = float(baked.mean())
            dest.default_value = valid_const(j['param'], v) if j['param'] == 'ior' else v  # glTF: IOR at least 1
            tree.nodes.remove(j['node'])
            bpy.data.images.remove(img)
            j['node'] = None
    jobs[:] = [j for j in jobs if j['node'] is not None]
    # colour bakes as JPEG (quality 90), data (normal, roughness, metallic, alpha, transmission) as PNG: the exporter
    # keeps the bytes of a PNG or JPEG file (it repacks roughness and metallic into one image)
    import tempfile
    tmp = tempfile.mkdtemp(prefix='glb-bake-')
    for i, j in enumerate(jobs):
        if j['node'].type != 'TEX_IMAGE':
            continue
        img = j['node'].image
        if j['param'] in ('base', 'emission'):
            if img.is_float:  # an 8-bit copy of a float bake
                px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                b = bpy.data.images.new(img.name + ' 8-bit', img.size[0], img.size[1], alpha=False)
                c = np.clip(px.reshape(-1, 4)[:, :3], 0, 1)  # linear to sRGB: an 8-bit image's pixels are encoded
                px.reshape(-1, 4)[:, :3] = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1 / 2.4) - 0.055)
                b.pixels.foreach_set(px)
                j['node'].image = b
                bpy.data.images.remove(img)
                img = b
            path = unique_path(tmp, safe_name(img.name), '.jpg')
            img.filepath_raw = path
            img.file_format = 'JPEG'
            scene.render.image_settings.quality = 90
            img.save(filepath=path, quality=90)
            img.source = 'FILE'
            img.filepath = path
            img.reload()
        else:  # PNG at zlib's highest level, grey when the map is one channel (Blender saves at a fast 15%)
            path = unique_path(tmp, safe_name(img.name), '.png')
            write_png(path, img, grey=j['param'] != 'normal')
            b = bpy.data.images.load(path)
            b.colorspace_settings.name = 'Non-Color'
            b.name = img.name
            j['node'].image = b
            bpy.data.images.remove(img)
            img = b
        img.pack()


def clear_missing_images():
    """Image nodes whose file is missing (in blender.org's own download) read nothing instead of Cycles' magenta."""
    missing = set()
    for tree in [m.node_tree for m in bpy.data.materials if m.use_nodes and m.node_tree] + list(bpy.data.node_groups):
        for n in tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image is not None and n.image.source in ('FILE', 'SEQUENCE', 'TILED') and not image_ok(n.image):
                missing.add(n.image.name)
                n.image = None
    if missing:
        note(f'images missing from the file, read as nothing: {", ".join(sorted(missing))}')
    return sorted(missing)


def safe_name(name):
    """A file name from an image name (the exporter names a file image after its file)."""
    return ''.join(c if c.isalnum() or c in ' ._()-' else '_' for c in name)[:80]


def unique_path(folder, stem, ext):
    path, i = os.path.join(folder, stem + ext), 1
    while os.path.exists(path):
        path, i = os.path.join(folder, f'{stem} {i}{ext}'), i + 1
    return path


def alpha_mask(mat):
    """A cut-out (alpha nearly all 0 or 1: leaves, decals) as glTF's MASK mode: a Math Round before the Principled
    BSDF's Alpha, which the exporter reads as alphaMode MASK at 0.5 (BLEND sorts badly in viewers)."""
    P = mat.node_tree.nodes.get('glb Principled')
    if P is None or not P.inputs['Alpha'].is_linked:
        return False
    link = P.inputs['Alpha'].links[0]
    n = link.from_node
    if n.type != 'TEX_IMAGE' or n.image is None:
        return False
    img = n.image
    w, h = img.size
    if not w or not h:
        return False
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    a = px.reshape(-1, 4)[:, 3 if link.from_socket.name == 'Alpha' else 0]
    if np.mean((a > 0.1) & (a < 0.9)) > 0.05:
        return False
    r = mat.node_tree.nodes.new('ShaderNodeMath')
    r.operation = 'ROUND'
    mat.node_tree.links.new(link.from_socket, r.inputs[0])
    mat.node_tree.links.new(r.outputs[0], P.inputs['Alpha'])
    return True


def write_png(path, img, grey=False):
    """An 8-bit image's pixels as a PNG (RGB, or grey from the red channel), rows Up-filtered, zlib level 9."""
    import struct
    import zlib
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    a = np.clip(np.round(px.reshape(h, w, 4) * 255), 0, 255).astype(np.uint8)[::-1]  # Blender's rows start at the bottom
    a = a[:, :, :1] if grey else a[:, :, :3]
    c = a.shape[2]
    rows = a.reshape(h, w * c).astype(np.int16)
    up = np.vstack([rows[:1], (rows[1:] - rows[:-1]) % 256]).astype(np.uint8)
    filt = np.full((h, 1), 2, dtype=np.uint8)
    filt[0, 0] = 0
    raw = np.hstack([filt, up]).tobytes()

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0 if grey else 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(data)


def has_shader_to_rgb(tree, seen=None):
    seen = seen if seen is not None else set()
    for n in tree.nodes:
        if n.type == 'SHADERTORGB':
            return True
        if n.type == 'GROUP' and n.node_tree and n.node_tree.name not in seen:
            seen.add(n.node_tree.name)
            if has_shader_to_rgb(n.node_tree, seen):
                return True
    return False


def bake_lighting(scene, objs, sizes):
    """EEVEE's Shader to RGB (toon shading reads the lit colour of a diffuse surface; Cycles has no such node) as a
    lighting bake per mesh: Cycles' DIFFUSE pass, direct light only (the lights, the world, their shadows: what EEVEE
    shades with) and no colour, with every material of the scene a white diffuse while it bakes, so no surface emits.
    The lit colour is then the diffuse colour x this image (replace_shader_to_rgb)."""
    images = {}
    all_objs = [o for o in scene.objects if o.type == 'MESH']
    saved = {o.name: [s.material for s in o.material_slots] for o in all_objs + objs}
    white = bpy.data.materials.new('glb lighting white')
    white.use_nodes = True
    temps = []
    with InLayer(objs):
        for o in all_objs:
            for s in o.material_slots:
                s.material = white
        for o in objs:
            me = o.data
            img = bpy.data.images.new(f'glb light {me.name}', sizes[me.name], sizes[me.name], alpha=True, float_buffer=True)
            images[me.name] = img
            m = bpy.data.materials.new(f'glb lighting {me.name}')
            m.use_nodes = True
            n = m.node_tree.nodes.new('ShaderNodeTexImage')
            n.image = img
            m.node_tree.nodes.active = n
            for s in o.material_slots:
                s.material = m
            if not o.material_slots:
                o.data.materials.append(m)
            temps.append(m)
            me.uv_layers.active = me.uv_layers[bake_uv(me)]
        r = scene.render
        engine = r.engine
        r.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 32
        r.bake.target = 'IMAGE_TEXTURES'
        r.bake.use_pass_direct, r.bake.use_pass_indirect, r.bake.use_pass_color = True, False, False
        with bpy.context.temp_override(**ops_override(objs)):
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT'}, margin=8, use_clear=True)
        r.engine = engine
    for o in all_objs + objs:
        for s, m in zip(o.material_slots, saved[o.name]):
            s.material = m
    for m in temps:
        bpy.data.materials.remove(m)
    bpy.data.materials.remove(white)
    note(f'lighting baked for {len(objs)} meshes with EEVEE Shader to RGB (toon shading)')
    return images


def replace_shader_to_rgb(mat, img, uv_name):
    """A material's Shader to RGB nodes as the mesh's baked lighting x the diffuse colour they read (node groups that
    hold one are copied for the material)."""
    def walk(tree):
        for n in list(tree.nodes):
            if n.type == 'GROUP' and n.node_tree and has_shader_to_rgb(n.node_tree):
                n.node_tree = n.node_tree.copy()
                walk(n.node_tree)
            elif n.type == 'SHADERTORGB':
                tex = tree.nodes.new('ShaderNodeTexImage')
                tex.image = img
                uv = tree.nodes.new('ShaderNodeUVMap')
                uv.uv_map = uv_name
                tree.links.new(uv.outputs['UV'], tex.inputs['Vector'])
                mul = tree.nodes.new('ShaderNodeMix')
                mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
                mul.inputs[0].default_value = 1.0
                tree.links.new(tex.outputs['Color'], mul.inputs[6])
                r = follow(n.inputs['Shader'], [])
                col = r[0].node.inputs.get('Color') if r and r[0].node.inputs.get('Color') is not None else None
                if col is not None and col.is_linked:
                    tree.links.new(col.links[0].from_socket, mul.inputs[7])
                else:
                    mul.inputs[7].default_value = col.default_value if col is not None else (0.8, 0.8, 0.8, 1.0)
                for link in list(n.outputs['Color'].links):
                    tree.links.new(mul.outputs[2], link.to_socket)
                for link in list(n.outputs['Alpha'].links):
                    v = tree.nodes.new('ShaderNodeValue')
                    v.outputs[0].default_value = 1.0
                    tree.links.new(v.outputs[0], link.to_socket)
                tree.nodes.remove(n)
    walk(mat.node_tree)


def convert_materials(scene):
    """Every material of what renders, as a Principled BSDF the exporter maps (see the header)."""
    make_local(scene)
    clear_missing_images()
    sources = instance_sources(scene)
    objs = [o for o in scene.objects if renders(o) and o.type == 'MESH']
    objs += [bpy.data.objects[n] for n in sources if n in bpy.data.objects and bpy.data.objects[n].type == 'MESH']
    places, users = {}, {}  # mesh -> world matrices; material -> meshes
    for o in {o.name: o for o in objs}.values():
        me = o.data
        if not me.polygons:  # loose edges and points: no surface to shade
            continue
        places.setdefault(me.name, [])
        if o.name in sources:
            places[me.name] += sources[o.name]
        if renders(o) and o.name in bpy.context.view_layer.objects:
            places[me.name].append(o.matrix_world.copy())
        for s in o.material_slots:
            if s.material and s.material.use_nodes:
                users.setdefault(s.material.name, {}).setdefault(me.name, []).append(o)
    jobs, rep, kept, rewired, unknown, toon = [], {}, [], [], set(), set()
    bake_meshes = {}
    plans = {}
    for mname, by_mesh in users.items():
        mat = bpy.data.materials[mname]
        meshes = [bpy.data.meshes[m] for m in by_mesh]
        plan = analyse(mat, meshes)
        if plan is None:
            continue
        unknown |= set(plan['unknown'])
        if has_shader_to_rgb(mat.node_tree):
            toon.add(mname)
        elif plan['keep']:
            kept.append(mname)
            continue
        if mname not in toon and not needs_bake(plan):
            rebuild(mat, plan, jobs, 16)
            rewired.append(mname)
            continue
        plans[mname] = by_mesh
        for m, os_ in by_mesh.items():
            bake_meshes.setdefault(m, os_[0])
    # meshes that bake: a UV map each
    unwrap([o for m, o in bake_meshes.items() if 'glb_intercept' not in bpy.data.meshes[m].attributes])
    lit = {}
    toon_meshes = {m: bake_meshes[m] for mname in toon for m in plans.get(mname, {}) if 'glb_intercept' not in bpy.data.meshes[m].attributes}
    if toon_meshes:
        lit = bake_lighting(scene, list(toon_meshes.values()),
                            {m: texel_size(scene, bpy.data.meshes[m], places.get(m) or [o.matrix_world]) for m, o in toon_meshes.items()})
    for mname, by_mesh in plans.items():
        mat = bpy.data.materials[mname]
        for i, (mesh_name, os_) in enumerate(by_mesh.items()):
            me = bpy.data.meshes[mesh_name]
            m = mat if len(by_mesh) == 1 else mat.copy()
            if m is not mat:
                m.name = f'{mat.name} ({mesh_name})'
                for o in os_:
                    for s in o.material_slots:
                        if s.material == mat:
                            if s.link == 'OBJECT':
                                s.material = m
                            else:
                                idx = s.slot_index
                                me.materials[idx] = m
            if mname in toon and mesh_name in lit:
                replace_shader_to_rgb(m, lit[mesh_name], bake_uv(me))
            plan = analyse(m, [me])
            size = texel_size(scene, me, places.get(mesh_name) or [os_[0].matrix_world])
            rebuild(m, plan, jobs, size, vertex_mesh=me if 'glb_intercept' in me.attributes else None, uv_name=bake_uv(me))
            rep[mesh_name] = bake_meshes[mesh_name]
    run_bakes(scene, jobs, rep)
    masked = [m.name for m in bpy.data.materials if m.use_nodes and m.node_tree and alpha_mask(m)]
    if masked:
        note(f'{len(masked)} cut-out materials as alpha MASK: {", ".join(masked[:8])}{", ..." if len(masked) > 8 else ""}')
    px = sum(j['node'].image.size[0] * j['node'].image.size[1] for j in jobs if j['node'] is not None and j['node'].type == 'TEX_IMAGE')
    note(f'materials: {len(kept)} kept as they are, {len(rewired)} rewired to a Principled BSDF, '
         f'{len(plans)} baked ({len(jobs)} images, {px / 1e6:.1f} Mpx on {len(rep)} meshes)'
         + (f'; shader nodes read as black: {", ".join(sorted(unknown))}' if unknown else ''))
    return {'kept': kept, 'rewired': rewired, 'baked': sorted(plans), 'images': len(jobs), 'megapixels': round(px / 1e6, 1),
            'unknown_shaders': sorted(unknown)}


def prepare(scene, keep=(), steps=('render', 'meshes', 'modifiers', 'hair', 'materials', 'lights'), hair_strands=None,
            bake_scale=1.0):
    global BAKE_SCALE
    BAKE_SCALE = bake_scale
    out = {'bake_scale': bake_scale}
    if 'render' in steps:
        render_settings(scene)
    if 'meshes' in steps:
        to_meshes(scene)
    if 'hair' in steps and 'hair_to_mesh' in globals():
        out['hair'] = hair_to_mesh(scene, hair_strands)
    if 'modifiers' in steps:
        apply_modifiers(scene, set(keep))
    if 'lights' in steps:  # before the materials: cards the camera doesn't see are left out, not baked
        out['lights'] = convert_area_lights(scene)
    if 'materials' in steps:
        out['materials'] = convert_materials(scene)
    return out


def world_hdrs(scene, path, width=1024):
    """world_hdr, and when the world shows the camera something else than it lights with (a Light Path's Is Camera
    Ray), the camera's view too, as <name>-background.hdr: a viewer's background, the first its environment."""
    out = {'environment': world_hdr(scene, path, width)}
    w = scene.world
    if w is not None and w.use_nodes and any(n.type == 'LIGHT_PATH' for n in w.node_tree.nodes):
        bg = path[:-4] + '-background.hdr' if path.endswith('.hdr') else path + '-background.hdr'
        out['background'] = world_hdr(scene, bg, width, camera_view=True)
    return out


def world_hdr(scene, path, width=1024, camera_view=False):
    """The scene's world as an equirectangular Radiance HDR (glTF has no environment): a Cycles render of the world
    alone through a panoramic camera at the world's +X in the middle, Blender's Z up (three.js's equirectangular
    mapping after the exporter's Y-up conversion), as the world lights the scene (Light Path outputs as for a
    diffuse ray: a world that shows the camera another background keeps its lighting)."""
    if scene.world is None:
        return None
    ws = bpy.data.scenes.new('glb world')
    world = scene.world.copy()
    if world.use_nodes:  # the world's surface only: a volume (fog) fills the scene's space, not its surroundings
        for n in [n for n in world.node_tree.nodes if n.type == 'OUTPUT_WORLD']:
            for link in list(n.inputs['Volume'].links):
                world.node_tree.links.remove(link)
    if world.use_nodes and not camera_view:  # as it lights the scene: a Light Path's "Is Camera Ray" is the camera's view only
        tree = world.node_tree
        for n in [n for n in tree.nodes if n.type == 'LIGHT_PATH']:
            for out in n.outputs:
                for link in list(out.links):
                    v = tree.nodes.new('ShaderNodeValue')
                    v.outputs[0].default_value = {'Is Diffuse Ray': 1.0, 'Is Reflection Ray': 1.0}.get(out.name, 0.0)
                    tree.links.new(v.outputs[0], link.to_socket)
    ws.world = world
    ws.render.engine = 'CYCLES'
    ws.cycles.device = 'CPU'
    ws.cycles.samples = 64
    ws.cycles.use_denoising = False
    ws.render.resolution_x, ws.render.resolution_y, ws.render.resolution_percentage = width, width // 2, 100
    ws.render.image_settings.file_format = 'HDR'
    ws.view_settings.view_transform = 'Standard'
    ws.view_settings.look = 'None'
    ws.view_settings.exposure = 0
    ws.view_settings.gamma = 1
    ws.render.film_transparent = False
    cam = bpy.data.cameras.new('glb world')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('glb world', cam)
    ws.collection.objects.link(co)
    co.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    ws.camera = co
    ws.render.filepath = path
    with bpy.context.temp_override(scene=ws):
        bpy.ops.render.render(write_still=True, scene=ws.name)
    bpy.data.objects.remove(co)
    bpy.data.cameras.remove(cam)
    bpy.data.scenes.remove(ws)
    bpy.data.worlds.remove(world)
    note(f'world rendered to {os.path.basename(path)} ({width} x {width // 2})')
    return path


# ---------------------------------------------------------------------------------------------------------------------
# hair: the strands as ribbon meshes (glTF has no curves; the exporter writes no hair)

HAIR_INFO_ATTR = {'Intercept': 'glb_intercept', 'Random': 'glb_random'}


def hair_to_mesh(scene, max_strands=None):
    """max_strands: when the strands the render shows don't fit the upload limit, this many of them, evenly picked,
    each wider by the ratio so the coat covers what it did."""
    """Hair particle systems that render as strands: every strand the render shows (children at their render count,
    render steps) as a ribbon one strand wide (Diameter Root to Tip x Radius Scale), lying across the strand and the
    emitter's surface, its normals the surface's at the root. The hair material reads the strand's position along it
    (Hair Info Intercept), its random value and the emitter's attributes at its root; they are written on the ribbon
    as attributes and the material reads those."""
    from mathutils.bvhtree import BVHTree
    done = []
    vl = bpy.context.view_layer
    for o in [o for o in scene.objects if renders(o) and o.type == 'MESH' and o.name in vl.objects]:
        for m in list(o.modifiers):
            if m.type != 'PARTICLE_SYSTEM' or not m.show_render:
                continue
            st = m.particle_system.settings
            if st.type != 'HAIR' or st.render_type != 'PATH':
                continue
            st.display_step = st.render_step
            m.show_viewport = True
            vl.update()
            before = set(bpy.data.objects.keys())
            vl.objects.active = o
            with bpy.context.temp_override(**ops_override([o])):
                bpy.ops.object.modifier_convert(modifier=m.name)
            made = [bpy.data.objects[n] for n in set(bpy.data.objects.keys()) - before]
            if not made:
                continue
            eo = made[0]
            em = eo.data
            V = len(em.vertices)
            co = np.empty(V * 3, dtype=np.float32)
            em.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            mw = np.array(eo.matrix_world, dtype=np.float64)
            co = (co @ mw[:3, :3].T + mw[:3, 3]).astype(np.float64)  # world space
            ed = np.empty(len(em.edges) * 2, dtype=np.int32)
            em.edges.foreach_get('vertices', ed)
            ed = ed.reshape(-1, 2)
            bpy.data.objects.remove(eo)
            bpy.data.meshes.remove(em)
            m.show_viewport = False
            m.show_render = False
            # strands: runs of vertices joined by an edge to the next one
            nxt = np.zeros(V, dtype=bool)
            a, b = ed.min(axis=1), ed.max(axis=1)
            nxt[a[b == a + 1]] = True
            starts = np.flatnonzero(np.concatenate(([True], ~nxt[:-1])))
            ends = np.concatenate((starts[1:], [V]))
            keep = (ends - starts) >= 2
            starts, ends = starts[keep], ends[keep]
            all_strands = len(starts)
            widen = 1.0
            if max_strands and len(starts) > max_strands:
                pick = np.linspace(0, len(starts) - 1, max_strands).astype(np.int64)
                starts, ends = starts[pick], ends[pick]
                widen = all_strands / max_strands
            idx = np.concatenate([np.arange(s, e) for s, e in zip(starts, ends)])
            lens = ends - starts
            strand = np.repeat(np.arange(len(starts)), lens)
            first = np.repeat(np.concatenate(([0], np.cumsum(lens)[:-1])), lens)
            pos_in = np.arange(len(idx)) - first
            t = pos_in / np.repeat(lens - 1, lens)
            P = co[idx]
            # tangents along each strand
            T = np.zeros_like(P)
            T[:-1] = P[1:] - P[:-1]
            last = np.cumsum(lens) - 1
            T[last] = P[last] - P[last - 1]
            T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
            # the emitter's surface at each root: normal, and its attributes
            dg = bpy.context.evaluated_depsgraph_get()
            ev = o.evaluated_get(dg)
            bvh = BVHTree.FromObject(ev, dg)
            inv = o.matrix_world.inverted()
            emesh = ev.to_mesh()
            nmat = o.matrix_world.to_3x3().inverted().transposed()
            roots = P[t == 0]
            rnorm = np.zeros((len(roots), 3))
            rface = np.zeros(len(roots), dtype=np.int64)
            from mathutils import Vector
            for i, rp in enumerate(roots):
                loc, nrm, fi, _ = bvh.find_nearest(inv @ Vector(rp))
                if fi is None:
                    rnorm[i] = (0, 0, 1)
                    continue
                n = nmat @ nrm
                n.normalize()
                rnorm[i] = n
                rface[i] = fi
            N = rnorm[strand]
            W = np.cross(T, N)
            bad = np.linalg.norm(W, axis=1) < 1e-8
            W[bad] = np.cross(T[bad], (1, 0, 0))
            W /= np.maximum(np.linalg.norm(W, axis=1, keepdims=True), 1e-12)
            half = 0.5 * widen * st.radius_scale * (st.root_radius * (1 - t) + st.tip_radius * t)
            half = np.maximum(half, 1e-5)
            L = P - W * half[:, None]
            R = P + W * half[:, None]
            nv = len(P)
            verts = np.empty((nv * 2, 3))
            verts[0::2], verts[1::2] = L, R
            # quads between consecutive points of a strand
            seg = np.flatnonzero(pos_in[:-1] + 1 == pos_in[1:])
            quads = np.stack([seg * 2, seg * 2 + 1, seg * 2 + 3, seg * 2 + 2], axis=1)
            local = np.array(o.matrix_world.inverted(), dtype=np.float64)
            verts = verts @ local[:3, :3].T + local[:3, 3]
            me = bpy.data.meshes.new(f'{o.name} {m.particle_system.name} strands')
            me.vertices.add(len(verts))
            me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
            me.loops.add(len(quads) * 4)
            me.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
            me.polygons.add(len(quads))
            me.polygons.foreach_set('loop_start', np.arange(0, len(quads) * 4, 4, dtype=np.int32))
            me.update(calc_edges=True)
            # the root normal on every corner (custom normals), in the emitter's space
            nl = (np.repeat(N, 2, axis=0) @ np.array(o.matrix_world.to_3x3(), dtype=np.float64))
            nl /= np.maximum(np.linalg.norm(nl, axis=1, keepdims=True), 1e-12)
            me.normals_split_custom_set_from_vertices([tuple(v) for v in nl])
            att = me.attributes.new('glb_intercept', 'FLOAT', 'POINT')
            att.data.foreach_set('value', np.repeat(t, 2).astype(np.float32))
            rng = np.random.default_rng(1).random(len(starts)).astype(np.float32)
            att = me.attributes.new('glb_random', 'FLOAT', 'POINT')
            att.data.foreach_set('value', np.repeat(rng[strand], 2))
            # the emitter's colour attributes at each root (the face's average)
            for ca in [a for a in emesh.attributes if a.data_type in ('FLOAT_COLOR', 'BYTE_COLOR') and not a.name.startswith('.')]:
                vals = np.empty(len(ca.data) * 4, dtype=np.float32)
                ca.data.foreach_get('color', vals)
                vals = vals.reshape(-1, 4)
                if ca.domain == 'CORNER':
                    ls = np.empty(len(emesh.polygons), dtype=np.int32)
                    lt = np.empty(len(emesh.polygons), dtype=np.int32)
                    emesh.polygons.foreach_get('loop_start', ls)
                    emesh.polygons.foreach_get('loop_total', lt)
                    face = np.array([vals[ls[f]:ls[f] + lt[f]].mean(axis=0) for f in range(len(ls))])
                elif ca.domain == 'POINT':
                    pv = [list(p.vertices) for p in emesh.polygons]
                    face = np.array([vals[v].mean(axis=0) for v in pv])
                else:
                    face = vals
                rc = face[rface][strand]
                a2 = me.attributes.new(ca.name, 'FLOAT_COLOR', 'POINT')
                a2.data.foreach_set('color', np.repeat(rc, 2, axis=0).astype(np.float32).ravel())
            ev.to_mesh_clear()
            ob = bpy.data.objects.new(me.name, me)
            for c in o.users_collection:
                c.objects.link(ob)
            ob.matrix_world = o.matrix_world
            # the hair material, reading the ribbon's attributes for the hair's own data
            mat = o.material_slots[st.material - 1].material if 0 < st.material <= len(o.material_slots) else None
            if mat is not None:
                hm = mat.copy()
                hm.name = f'{mat.name} (strands)'
                hair_inputs(hm)
                me.materials.append(hm)
            mb = (len(verts) * 40 + len(quads) * 24) / 1e6
            done.append({'emitter': o.name, 'system': m.particle_system.name, 'strands': int(len(starts)),
                         'render_strands': int(all_strands), 'widened': round(widen, 3),
                         'triangles': int(len(quads) * 2), 'approx_mb': round(mb, 1)})
            note(f'hair {o.name}/{m.particle_system.name}: {len(starts)} of the render\'s {all_strands} strands as ribbons'
                 + (f' {widen:.2f} x wider' if widen > 1 else '') + f', {len(quads) * 2} triangles (about {mb:.0f} MB)')
    return done


def hair_inputs(mat):
    """A hair material on a ribbon mesh: Hair Info's Intercept and Random from the ribbon's attributes."""
    tree = mat.node_tree
    for n in [n for n in tree.nodes if n.type == 'HAIR_INFO']:
        for out in n.outputs:
            if not out.is_linked:
                continue
            name = HAIR_INFO_ATTR.get(out.name)
            if name is None:
                for link in list(out.links):
                    to = link.to_socket
                    tree.links.remove(link)
                    if out.name == 'Is Strand' and hasattr(to, 'default_value'):
                        to.default_value = 1.0 if to.type == 'VALUE' else to.default_value
                continue
            a = tree.nodes.new('ShaderNodeAttribute')
            a.attribute_type = 'GEOMETRY'
            a.attribute_name = name
            for link in list(out.links):
                tree.links.new(a.outputs['Fac'], link.to_socket)
    for g in [n for n in tree.nodes if n.type == 'GROUP' and n.node_tree]:
        if any(x.type == 'HAIR_INFO' for x in g.node_tree.nodes):
            g.node_tree = g.node_tree.copy()
            hair_inputs(type('M', (), {'node_tree': g.node_tree})())


# ---------------------------------------------------------------------------------------------------------------------
# area lights and emitters the camera doesn't see

# Cycles' blackbody colour (kernel/svm/math_util.h svm_math_blackbody_color_rec709, kernel/tables.h), clamped at 0
BB_R = ((1.61919106e+03, -2.05010916e-03, 5.02995757e+00), (2.48845471e+03, -1.11330907e-03, 3.22621544e+00),
        (3.34143193e+03, -4.86551192e-04, 1.76486769e+00), (4.09461742e+03, -1.27446582e-04, 7.25731635e-01),
        (4.67028036e+03, 2.91258199e-05, 1.26703442e-01), (4.59509185e+03, 2.87495649e-05, 1.50345020e-01),
        (3.78717450e+03, 9.35907826e-06, 3.99075871e-01))
BB_G = ((-4.88999748e+02, 6.04330754e-04, -7.55807526e-02), (-7.55994277e+02, 3.16730098e-04, 4.78306139e-01),
        (-1.02363977e+03, 1.20223470e-04, 9.36662319e-01), (-1.26571316e+03, 4.87340896e-06, 1.27054498e+00),
        (-1.42529332e+03, -4.01150431e-05, 1.43972784e+00), (-1.17554822e+03, -2.16378048e-05, 1.30408023e+00),
        (-5.00799571e+02, -4.59832026e-06, 1.09098763e+00))
BB_B = ((5.96945309e-11, -4.85742887e-08, -9.70622247e-05, -4.07936148e-03),
        (2.40430366e-11, 5.55021075e-08, -1.98503712e-04, 2.89312858e-02),
        (-1.40949732e-11, 1.89878968e-07, -3.56632824e-04, 9.10767778e-02),
        (-3.61460868e-11, 2.84822009e-07, -4.93211319e-04, 1.56723440e-01),
        (-1.97075738e-11, 1.75359352e-07, -2.50542825e-04, -2.22783266e-02),
        (-1.61997957e-13, -1.64216008e-08, 3.86216271e-04, -7.38077418e-01),
        (6.72650283e-13, -2.73078809e-08, 4.24098264e-04, -7.52335691e-01))


def blackbody(t):
    if t >= 12000:
        c = (0.8262954810464208, 0.9945080501520986, 1.566307710274283)
    elif t < 800:
        c = (5.413294490189271, -0.20319390035873933, -0.0822535242887164)
    else:
        i = 6 if t >= 6365 else 5 if t >= 3315 else 4 if t >= 1902 else 3 if t >= 1449 else 2 if t >= 1167 else 1 if t >= 965 else 0
        r, g, b = BB_R[i], BB_G[i], BB_B[i]
        c = (r[0] / t + r[1] * t + r[2], g[0] / t + g[1] * t + g[2], ((b[0] * t + b[1]) * t + b[2]) * t + b[3])
    return np.maximum(np.array(c), 0.0)


def eval_ray_length(sock, r, depth=0):
    """A light node tree's factor at ray length r: Light Path Ray Length through Math and Map Range nodes, or None."""
    if depth > 12:
        return None
    lk = follow(sock, [])
    if lk is None:
        return default_of(sock) if not isinstance(default_of(sock), tuple) else None
    out, n = lk[0], lk[0].node
    if n.type == 'LIGHT_PATH':
        return r if out.name == 'Ray Length' else None
    if n.type == 'VALUE':
        return n.outputs[0].default_value
    if n.type == 'MATH':
        a = eval_ray_length(n.inputs[0], r, depth + 1)
        b = eval_ray_length(n.inputs[1], r, depth + 1)
        if a is None or b is None:
            return None
        op = n.operation
        v = {'ADD': lambda: a + b, 'SUBTRACT': lambda: a - b, 'MULTIPLY': lambda: a * b,
             'DIVIDE': lambda: a / b if b else 0.0, 'POWER': lambda: a ** b if a >= 0 else 0.0,
             'MINIMUM': lambda: min(a, b), 'MAXIMUM': lambda: max(a, b)}.get(op)
        if v is None:
            return None
        v = v()
        return min(max(v, 0.0), 1.0) if n.use_clamp else v
    if n.type == 'MAP_RANGE' and n.data_type == 'FLOAT':
        x = eval_ray_length(n.inputs['Value'], r, depth + 1)
        if x is None:
            return None
        f0, f1, t0, t1 = (n.inputs[k].default_value for k in ('From Min', 'From Max', 'To Min', 'To Max'))
        t = (x - f0) / (f1 - f0) if f1 != f0 else 0.0
        if n.interpolation_type == 'STEPPED':
            steps = n.inputs['Steps'].default_value
            t = math.floor(t * (steps + 1)) / steps if steps > 0 else t
        if n.clamp:
            t = min(max(t, 0.0), 1.0)
        return t0 + (t1 - t0) * t
    return None


def light_emission(L):
    """A light's colour and power multiplier from its temperature and its node tree (Cycles: an Emission node's Color,
    or a Blackbody, and Strength), and the distance at which a Light Path ray-length falloff ends its light (a Mix with
    nothing, by a factor of Ray Length): glTF's range, where the light fades to nothing."""
    color = np.array(L.color[:3], dtype=np.float64)
    mult = 1.0
    L['glb_range'] = 0.0
    if getattr(L, 'use_temperature', False):
        color = color * blackbody(L.temperature)
    if L.use_nodes and L.node_tree:
        out = next((n for n in L.node_tree.nodes if n.type == 'OUTPUT_LIGHT' and n.is_active_output), None)
        r = follow(out.inputs['Surface'], []) if out else None
        for _ in range(16):
            if r is None:
                break
            n = r[0].node
            if n.type == 'MIX_SHADER':
                a, b = follow(n.inputs[1], []), follow(n.inputs[2], [])
                if a is not None and b is None:  # the light fades out as the factor reaches 1
                    for d in np.concatenate([np.linspace(0.01, 10, 1000), np.linspace(10, 1000, 991)]):
                        f = eval_ray_length(n.inputs[0], float(d))
                        if f is None:
                            break
                        if f >= 0.999:
                            L['glb_range'] = float(d)
                            break
                r = a if a is not None and (b is None or a[0].node.type == 'EMISSION') else b
                continue
            if n.type == 'ADD_SHADER':
                r = follow(n.inputs[0], []) or follow(n.inputs[1], [])
                continue
            if n.type == 'EMISSION':
                c = follow(n.inputs['Color'], [])
                if c is None:
                    color = color * np.array(n.inputs['Color'].default_value[:3])
                elif c[0].node.type == 'BLACKBODY' and not c[0].node.inputs['Temperature'].is_linked:
                    color = color * blackbody(c[0].node.inputs['Temperature'].default_value)
                if not n.inputs['Strength'].is_linked:
                    mult *= n.inputs['Strength'].default_value
            break
    return color, mult


def flatten_light_nodes(scene):
    """Lights' node trees (in a Cycles scene: EEVEE ignores them) and temperature as their plain colour, power and
    range, which the exporter reads (it takes the power without an Emission node's Strength, and no Blackbody colour or
    ray-length falloff)."""
    done = []
    cycles = scene.render.engine == 'CYCLES'
    for o in [o for o in scene.objects if o.type == 'LIGHT']:
        L = o.data
        if not (L.use_nodes and L.node_tree) and not getattr(L, 'use_temperature', False):
            continue
        if not cycles:  # EEVEE renders lights without their node trees: only the temperature counts
            L.use_nodes = False
        color, mult = light_emission(L)
        m = float(color.max()) or 1.0
        L.color = tuple(color / m)
        L.energy = L.energy * mult * m
        if L.get('glb_range'):  # the exporter writes the custom distance as glTF's range
            L.use_custom_distance = True
            L.cutoff_distance = L['glb_range']
        L.use_nodes = False
        if hasattr(L, 'use_temperature'):
            L.use_temperature = False
        done.append(o.name)
    if done:
        note(f'{len(done)} lights with node trees or a temperature as plain colour and power')
    return done


def add_spot(name, matrix, power, color, spread, size, colls):
    """A spot light standing in for a Lambertian emitter of the given power (Cycles watts): its intensity along the
    axis is the emitter's, P / pi (a Blender spot of power E has E / 4 pi), over the emitter's spread (180 degrees: a
    hemisphere, glTF's widest cone), fully blended so it falls off softly."""
    L = bpy.data.lights.new(name, 'SPOT')
    L.energy = 4.0 * power
    L.color = color[:3]
    L.spot_size = min(spread, math.pi * 0.9999)  # glTF: outer cone angle at most pi / 2 (exactly pi / 2 rounds over it)
    L.spot_blend = 1.0
    L.shadow_soft_size = size / 2
    ob = bpy.data.objects.new(name, L)
    for c in colls:
        c.objects.link(ob)
    ob.matrix_world = matrix
    return ob


def emitter_plane(name, matrix, sx, sy, disk, color, strength, colls):
    """A one-sided emissive plane facing -Z (as an area light emits), sx by sy, in the light's place."""
    me = bpy.data.meshes.new(name)
    if disk:
        k = 32
        ring = [(0.5 * sx * math.cos(2 * math.pi * i / k), 0.5 * sy * math.sin(2 * math.pi * i / k), 0) for i in range(k)]
        me.from_pydata(ring, [], [list(range(k))[::-1]])
    else:
        hx, hy = sx / 2, sy / 2
        me.from_pydata([(-hx, -hy, 0), (-hx, hy, 0), (hx, hy, 0), (hx, -hy, 0)], [], [[0, 1, 2, 3]])  # normal -Z
    me.update()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    P = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    P.inputs['Base Color'].default_value = BLACK
    P.inputs['Roughness'].default_value = 1.0
    P.inputs['Specular IOR Level'].default_value = 0.0
    P.inputs['Emission Color'].default_value = tuple(color[:3]) + (1.0,)
    P.inputs['Emission Strength'].default_value = strength
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    for c in colls:
        c.objects.link(ob)
    ob.matrix_world = matrix
    ob.visible_shadow = False
    return ob


def mean_emission(scene, o, mat):
    """The average emitted colour x strength of a material on an object (a Cycles bake when it isn't constant)."""
    out = output_node(mat.node_tree) if mat.use_nodes else None
    c = closure(out.inputs['Surface'], [], set()) if out else {}
    e = c.get('emission')
    if e is None:
        return None
    if is_const(e):
        return np.array(as_color(e[1])[:3])
    if not o.data.polygons:
        return None
    m = mat.copy()
    tree = m.node_tree
    out = output_node(tree)
    c = closure(out.inputs['Surface'], [], set())
    src = Nodes(tree).sock(c['emission'], 'color')
    img = bpy.data.images.new('glb mean emission', 32, 32, alpha=True, float_buffer=True)
    n = tree.nodes.new('ShaderNodeTexImage')
    n.image = img
    unwrap([o])
    uv = tree.nodes.new('ShaderNodeUVMap')
    uv.uv_map = bake_uv(o.data)
    tree.links.new(uv.outputs['UV'], n.inputs['Vector'])
    slots = [s.material for s in o.material_slots]
    for s in o.material_slots:
        s.material = m
    set_surface(tree, src, 'emit')
    tree.nodes.active = n
    o.data.uv_layers.active = o.data.uv_layers[bake_uv(o.data)]
    r = scene.render
    saved = r.engine
    r.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    r.bake.target = 'IMAGE_TEXTURES'
    with InLayer([o]):
        with bpy.context.temp_override(**ops_override([o])):
            bpy.ops.object.bake(type='EMIT', margin=0, use_clear=True)
    r.engine = saved
    px = np.empty(32 * 32 * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    filled = px[:, 3] > 0
    mean = px[filled, :3].mean(axis=0) if filled.any() else np.zeros(3)
    for s, mat0 in zip(o.material_slots, slots):
        s.material = mat0
    bpy.data.images.remove(img)
    bpy.data.materials.remove(m)
    return mean


def convert_area_lights(scene):
    """glTF has no area lights (KHR_lights_punctual: point, spot, directional; no area light extension is ratified,
    and three.js's GLTFLoader loads none). Each area light becomes:
      - a spot light with the same colour, the area light's on-axis intensity (power x 4: see add_spot) and its
        spread, so a viewer without global illumination lights the scene as Blender does; a long light (more than
        3 times as long as wide) as up to 8 spots along it, sharing its power, so its light spreads along it;
      - when the camera sees the light (its Camera ray visibility, on for area lights in Cycles), a one-sided
        emissive plane (or disk) of its size, emission strength P / (pi x area): Cycles' area light radiance
        (kernel/light/area.h: eval_fac = 1/pi x 1/area) equals an emission shader's strength.
    Emissive meshes the camera doesn't see (reflector cards) are lit areas too: each becomes a spot light of the
    power it emits (strength x pi x area), and the card is left out."""
    flatten_light_nodes(scene)
    done = []
    for o in [o for o in scene.objects if renders(o) and o.type == 'LIGHT' and o.data.type == 'AREA']:
        L = o.data
        sc = o.matrix_world.to_scale()
        sx = L.size * abs(sc[0])
        sy = (L.size_y if L.shape in ('RECTANGLE', 'ELLIPSE') else L.size) * abs(sc[1])
        disk = L.shape in ('DISK', 'ELLIPSE')
        area = sx * sy * (math.pi / 4 if disk else 1.0)
        power = L.energy * 2 ** getattr(L, 'exposure', 0.0)
        if not getattr(L, 'normalize', True):  # power per unit area
            power *= area
        colls = o.users_collection
        # a long light as spots along its length (k of them, each 1/k of the power), so it spreads as it does
        long_x = sx >= sy
        aspect = max(sx, sy) / max(min(sx, sy), 1e-6)
        k = int(min(8, max(1, round(aspect)))) if aspect > 3 else 1
        spots = []
        from mathutils import Matrix
        for i in range(k):
            off = ((i + 0.5) / k - 0.5) * (L.size if long_x else (L.size_y if L.shape in ('RECTANGLE', 'ELLIPSE') else L.size))
            mw = o.matrix_world @ Matrix.Translation((off, 0, 0) if long_x else (0, off, 0))
            spot = add_spot(o.name + (f' (area as spot {i + 1}/{k})' if k > 1 else ' (area as spot)'), mw, power / k, L.color,
                            getattr(L, 'spread', math.pi), math.sqrt(area / k), colls)
            spot.data.use_shadow = L.use_shadow
            if L.use_custom_distance:
                spot.data.use_custom_distance = True
                spot.data.cutoff_distance = L.cutoff_distance
            spots.append(spot.name)
        plane = None
        if o.visible_camera and scene.render.engine == 'CYCLES':  # EEVEE never shows lights to the camera
            strength = power / (math.pi * max(area, 1e-8))
            mw = o.matrix_world.copy()
            mw.normalize()
            plane = emitter_plane(o.name + ' (area emitter)', mw, sx, sy, disk, L.color, strength, colls)
        o.hide_render = True
        done.append({'light': o.name, 'power_w': round(power, 3), 'size': [round(sx, 4), round(sy, 4)], 'spots': spots,
                     'plane': plane.name if plane else None})
    if done:
        note(f'{len(done)} area lights as spot lights' + (f' and {sum(1 for d in done if d["plane"])} emissive planes' if any(d['plane'] for d in done) else ''))
    cards = []
    for o in [o for o in scene.objects if renders(o) and o.type == 'MESH' and not o.visible_camera]:
        mats = [s.material for s in o.material_slots if s.material]
        emits = [mean_emission(scene, o, m) for m in mats]
        emits = [e for e in emits if e is not None and float(np.max(e)) > 0]
        if emits and len(emits) == len(mats):
            a = np.empty(len(o.data.polygons), dtype=np.float32)
            o.data.polygons.foreach_get('area', a)
            sc = o.matrix_world.to_scale()
            area = float(a.sum()) * abs(sc[0] * sc[1] * sc[2]) ** (2 / 3)
            col = np.mean(emits, axis=0)
            strength = float(col.max())
            power = strength * math.pi * area
            # the card's facing: its average normal
            n = np.zeros(3)
            for p in o.data.polygons:
                n += np.array(p.normal) * p.area
            from mathutils import Vector, Matrix
            d = (o.matrix_world.to_3x3() @ Vector(n)).normalized()
            rot = d.to_track_quat('-Z', 'Y').to_matrix().to_4x4()
            mw = Matrix.Translation(o.matrix_world @ Vector(np.mean([v.co for v in o.data.vertices], axis=0))) @ rot
            add_spot(o.name + ' (card as spot)', mw, power, tuple(col / max(strength, 1e-8)), math.pi, math.sqrt(area), o.users_collection)
            cards.append({'object': o.name, 'power_w': round(power, 3)})
        o.hide_render = True  # the camera doesn't see it
    if cards:
        note(f'{len(cards)} emissive objects the camera does not see as spot lights: {", ".join(c["object"] for c in cards)}')
    hidden = [o.name for o in scene.objects if o.type == 'MESH' and not o.visible_camera]
    return {'area_lights': done, 'emissive_cards': cards, 'invisible_to_camera': hidden}
