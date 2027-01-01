"""The log bridge of The Way Home, built in Blender from code: the same metres as the game (x along the road, y away from
the camera, z up; 1 m = 4 cm of the real world). Scans: Poly Haven (CC0). Run: python scene.py <width> <samples> <out.png> [what]"""
import bpy, sys, os, math, numpy as np
from mathutils import Vector, Matrix, Quaternion
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'a/')
W, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
rs = np.random.RandomState(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
lib = bpy.data.collections.new('lib')          # templates, never linked to the scene

# ---------------------------------------------------------------- noise and the shape of the land
_p = np.random.RandomState(3).rand(256, 256)
def vn(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); f, g = x - xi, y - yi; u, v = f*f*(3-2*f), g*g*(3-2*g)
    a, b, c, d = (_p[(xi+i) & 255, (yi+j) & 255] for i, j in ((0,0),(1,0),(0,1),(1,1)))
    return ((a*(1-u)+b*u)*(1-v) + (c*(1-u)+d*u)*v)*2-1
def fbm(x, y, o=4):
    s, a, n = 0, 1, 0
    for i in range(o): s = s + a*vn(x*2**i+i*17.3, y*2**i+i*9.1); n += a; a *= .5
    return s/n
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def xc(y): return 1.0 + np.interp(y, [-30,-8,0,12,24,60], [-1,0,0,2.2,3.4,9.]) + .7*np.sin(y*.5+1)*ss(0,6,y)
def hw(y): return np.interp(y, [-30,-14,-8,-3,0,6,10,14,60], [34,25,15,8.6,7.0,4.6,2.5,1.9,1.6])
def level(y): return 3.1*ss(9.6,13.2,y) + .045*np.maximum(0,y-13) + .25*ss(3,5,y)
def land(x, y):
    x, y = np.asarray(x,float), np.asarray(y,float)
    d = np.abs(x-xc(y)) - hw(y) + .9*fbm(x*.25,y*.25,3); dd = np.maximum(d,0)
    left = 6.0*(1-np.exp(-dd/3.8)); right = np.where(y<10, 1, .55)*10.5*(1-np.exp(-dd/7.2)) + .4*ss(0,1.5,dd)
    back = .05*np.maximum(0,y-10)*ss(0,6,dd) + 1.5*fbm(x*.06+4,y*.06,3)*ss(8,20,y)*ss(0,5,dd)
    bank = np.where(x<xc(y), left, right*(1-.5*ss(10,26,y)))
    bed = -.85*(1-ss(-1.4,.1,d))
    return level(y)*np.where(d>0,np.maximum(.6,1-.02*dd),1) + bed + bank*(1-.55*ss(12,40,y)) + back + .16*fbm(x*.9,y*.9,4)*ss(-1,.6,d) + .05*fbm(x*3.1,y*3.1,3)
land0 = land
def land(x, y):
    """The land, kept under the line from the lens to the road, so the near bank never hides the wheels."""
    x, y = np.asarray(x,float), np.asarray(y,float); z = land0(x,y); h = land0(x,np.zeros_like(x)); u = np.maximum(-y,0)
    return np.where(y<-.55, np.minimum(z, h+(7.65-h)*u/37.2-.5*ss(.55,1.3,u)-.3*ss(1.3,4,u)), z)
def nland(x, y, e=.12):
    n = np.stack([land(x-e,y)-land(x+e,y), land(x,y-e)-land(x,y+e), np.full(np.shape(x),2*e)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)

# ---------------------------------------------------------------- materials
def img(path, data):
    i = bpy.data.images.load(path, check_existing=True)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i
class M:
    """Node helper."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.n = s.t.nodes; s.b = next(n for n in s.n if n.type=='BSDF_PRINCIPLED'); s.o = next(n for n in s.n if n.type=='OUTPUT_MATERIAL')
    def node(s, t, **k):
        n = s.n.new(t)
        for a, v in k.items(): setattr(n, a, v)
        return n
    def link(s, a, b): s.t.links.new(a, b)
    def math(s, op, a, b=0, clamp=False):
        n = s.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if hasattr(v, 'links'): s.link(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[0]
    def mix(s, f, a, b):
        n = s.node('ShaderNodeMix', data_type='RGBA'); 
        for sock, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if hasattr(v, 'links'): s.link(v, sock)
            else: sock.default_value = v if not isinstance(v, tuple) else (*v, 1)
        return n.outputs[2]
    def mixf(s, f, a, b): return s.math('ADD', s.math('MULTIPLY', a, s.math('SUBTRACT', 1, f)), s.math('MULTIPLY', b, f))
    def noise(s, scale, detail=4, co=None, rough=.55):
        n = s.node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        s.link(co or s.pos(), n.inputs['Vector']); return n.outputs[0]
    def pos(s): 
        if not hasattr(s, '_g'): s._g = s.node('ShaderNodeNewGeometry')
        return s._g.outputs['Position']
    def up(s):
        s.pos(); x = s.node('ShaderNodeSeparateXYZ'); s.link(s._g.outputs['Normal'], x.inputs[0]); return x.outputs[2]
    def tex(s, id, kind, size, uv=False):
        n = s.node('ShaderNodeTexImage', image=img(next(D+'tex/'+f for f in os.listdir(D+'tex') if f.startswith(f'{id}_{kind}.')), kind != 'diff'))
        v = s.node('ShaderNodeVectorMath', operation='SCALE'); v.inputs[3].default_value = 1/size
        if uv: s.link(s.node('ShaderNodeTexCoord').outputs['UV'], v.inputs[0])
        else: s.link(s.pos(), v.inputs[0]); n.projection = 'BOX'; n.projection_blend = .35
        s.link(v.outputs[0], n.inputs[0]); return n.outputs[0]
    def tint(s, c, t):
        n = s.node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); n.inputs[0].default_value = 1; s.link(c, n.inputs[6]); n.inputs[7].default_value = (*t, 1); return n.outputs[2]
    def val(s, c): n = s.node('ShaderNodeRGBToBW'); s.link(c, n.inputs[0]); return n.outputs[0]
    def step(s, a, b, x): 
        n = s.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); s.link(x, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b; return n.outputs[0]
    def bump(s, h, dist, strength=1):
        n = s.node('ShaderNodeBump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist; s.link(h, n.inputs['Height']); s.link(n.outputs[0], s.b.inputs['Normal'])
    def disp(s, h, k, mid=.5):
        n = s.node('ShaderNodeDisplacement'); n.inputs['Scale'].default_value = k; n.inputs['Midlevel'].default_value = mid; s.link(h, n.inputs['Height']); s.link(n.outputs[0], s.o.inputs['Displacement']); s.m.displacement_method = 'BOTH'
    def set(s, col=None, rough=None, **k):
        for nme, v in (('Base Color', col), ('Roughness', rough), *k.items()):
            if v is None: continue
            i = s.b.inputs[nme.replace('_', ' ')]
            if hasattr(v, 'links'): s.link(v, i)
            else: i.default_value = (*v, 1) if isinstance(v, tuple) else v
        return s.m
MOSS_A, MOSS_B = (.036,.052,.009), (.1,.12,.022)
def moss_col(m): return m.mix(m.noise(2.2,5), MOSS_A, MOSS_B)

def ground():
    m = M('ground'); up = m.up()
    wet = m.node('ShaderNodeAttribute', attribute_name='wet').outputs[2]
    patch = m.step(.42,.6,m.noise(.22,5)); litter = m.mix(patch, m.tint(m.tex('forest_leaves_04','diff',7),(.62,.52,.42)), m.tint(m.tex('brown_mud_leaves_01','diff',7),(.75,.62,.5)))
    mud = m.tint(m.tex('mud_forest','diff',6),(.5,.38,.25)); steep = m.math('SUBTRACT',1,m.step(.62,.86,up))
    c = m.mix(steep, litter, mud); mossw = m.math('MULTIPLY', m.step(.44,.56,m.math('ADD',m.noise(.35,5),m.math('MULTIPLY',up,.12))), m.step(.25,.6,up))
    mossw = m.math('MULTIPLY', m.math('MULTIPLY', mossw, .6), m.math('SUBTRACT',1,wet)); c = m.mix(mossw, c, moss_col(m)); c = m.mix(m.math('MULTIPLY',wet,.9), c, m.tint(m.tex('river_small_rocks','diff',5),(.22,.19,.11)))
    h = m.mix(steep, m.tex('forest_leaves_04','disp',7), m.tex('mud_forest','disp',6)); m.bump(m.val(h),.38,1.)
    c = m.tint(c,(.62,.62,.56))
    return m.set(c, m.mixf(wet, m.mixf(mossw,m.mixf(m.noise(3,5),.38,.75),.95), .2), Specular_IOR_Level=.25)
def bark(name, id, size, k, tint, moss, uv=True, wet=.55):
    m = M(name); c = m.tint(m.tex(id,'diff',size,uv),tint); up = m.up(); n1 = m.noise(.55,5)
    w = m.step(.5,.62,m.math('ADD',m.math('MULTIPLY',n1,.8),m.math('ADD',m.math('MULTIPLY',up,.2),moss-.35)))
    h = m.val(m.tex(id,'disp',size,uv)); c = m.mix(m.math('SUBTRACT',1,m.step(.25,.6,h)), c, m.tint(c,(.3,.27,.25)))
    c = m.mix(w, c, moss_col(m)); hh = m.math('ADD', h, m.math('MULTIPLY', w, m.math('MULTIPLY',m.noise(9,3),.55))); m.disp(hh, k)
    return m.set(c, m.mixf(w, wet, .95))

# ---------------------------------------------------------------- geometry
def mesh(name, v, f, mat, uv=None, smooth=True, attrs=None):
    me = bpy.data.meshes.new(name); v = np.asarray(v,np.float32); f = np.asarray(f,np.int32)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); k = f.shape[1]
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0,f.size,k,dtype=np.int32))
    if uv is not None: me.uv_layers.new().data.foreach_set('uv', np.asarray(uv,np.float32)[f.ravel()].ravel())
    for a, d in (attrs or {}).items(): me.attributes.new(a,'FLOAT','POINT').data.foreach_set('value', np.asarray(d,np.float32).ravel())
    me.update(); me.validate()
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o
def grid(nu, nv, wrap=False):
    i, j = np.meshgrid(np.arange(nu-1), np.arange(nv-1), indexing='ij'); q = (i*nv+j).ravel(); return np.stack([q,q+nv,q+nv+1,q+1],1)
def spline(P, n):
    P = np.asarray(P,float); d = np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; from scipy.interpolate import CubicSpline, PchipInterpolator
    return CubicSpline(d,P,axis=0)(np.linspace(0,d[-1],n)) if len(P)>2 else P[0]+(P[1]-P[0])*np.linspace(0,1,n)[:,None], d[-1]
def tube(name, P, rad, mat, step=.045, lobes=None, sides=None, lump=.1, seed=0, tile=2.4):
    L0 = np.linalg.norm(np.diff(np.asarray(P,float),axis=0),axis=1).sum(); n = max(8,int(L0/step)); C, L = spline(P,n); T = np.gradient(C,axis=0); T /= np.linalg.norm(T,axis=1)[:,None]
    N = np.zeros_like(C); a = np.array([0,0,1.]) if abs(T[0,2])<.8 else np.array([1.,0,0]); N[0] = a-T[0]*a.dot(T[0]); N[0] /= np.linalg.norm(N[0])
    for i in range(1,n): v = N[i-1]-T[i]*N[i-1].dot(T[i]); N[i] = v/np.linalg.norm(v)
    B = np.cross(T,N); t = np.linspace(0,1,n); r = np.array([rad(u) for u in t]); k = sides or int(np.clip(2*np.pi*r.max()/step,14,260)); th = np.linspace(0,2*np.pi,k)
    R = r[:,None]*(1+lump*fbm(np.cos(th)[None]*1.4+seed*7+t[:,None]*0, np.sin(th)[None]*1.4+t[:,None]*L*.5,4))
    if lobes: R = R*lobes(t[:,None],th[None],L)
    V = C[:,None]+R[...,None]*(np.cos(th)[None,:,None]*N[:,None]+np.sin(th)[None,:,None]*B[:,None]); around = max(1,round(2*np.pi*np.median(r)/tile))
    uv = np.stack(np.broadcast_arrays(th[None]/2/np.pi*around*tile, (t*L)[:,None]),-1)
    return mesh(name, V.reshape(-1,3), grid(n,k), mat, uv.reshape(-1,2)), C
def append(name, pick=None):
    f = f'{D}{name}/{name}.blend'
    with bpy.data.libraries.load(f) as (a, b): b.objects = [o for o in a.objects if pick is None or pick(o)]
    out = []
    for o in b.objects:
        if o and o.type == 'MESH':
            o.parent = None; o.modifiers.clear(); o.animation_data_clear(); out.append(o)
    return out
def glb(path):
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); return [o for o in bpy.data.objects if o not in old]
def scatter(name, objs, p, n, s, yaw=None, k=None):
    """Instances of `objs` on points: one small square per instance (face instancing)."""
    p, n, s = np.asarray(p,float), np.asarray(n,float), np.asarray(s,float); N = len(p)
    if not N: return
    yaw = rs.rand(N)*6.283 if yaw is None else yaw; pick = rs.randint(0,len(objs),N) if k is None else k
    a = np.where(np.abs(n[:,:1])<.9, [[1.,0,0]], [[0,1.,0]]); u = a-n*(a*n).sum(1,keepdims=True); u /= np.linalg.norm(u,axis=1)[:,None]; v = np.cross(n,u)
    U = u*np.cos(yaw)[:,None]+v*np.sin(yaw)[:,None]; V = np.cross(n,U)
    for i, o in enumerate(objs):
        m = pick==i; c = int(m.sum())
        if not c: continue
        h = s[m][:,None]/2; q = np.stack([p[m]-U[m]*h-V[m]*h, p[m]+U[m]*h-V[m]*h, p[m]+U[m]*h+V[m]*h, p[m]-U[m]*h+V[m]*h],1).reshape(-1,3)
        par = mesh(f'{name}.{i}', q, np.arange(4*c).reshape(-1,4), None, smooth=False); par.instance_type = 'FACES'; par.use_instance_faces_scale = True; par.show_instancer_for_render = False
        ch = bpy.data.objects.new(f'{name}.{i}.src', o.data); sc.collection.objects.link(ch); ch.parent = par
        # the scans stand on their own origin; their object scale is in the mesh
def leafy(objs, tint=(1,1,1), glow=.4, hue=.478, sat=.78, val=.6, spec=.2, gloss=.42):
    """One leaf shader for every plant: its own colour and cut-out, and sunlight through the leaf."""
    for o in objs:
        for m in o.data.materials:
            if not m or not m.use_nodes or m.get('leafy') or 'trunk' in m.name or 'branch' in m.name: continue
            t = m.node_tree; im = {}
            for n in t.nodes:
                if n.type=='TEX_IMAGE' and n.image:
                    k = n.image.name.lower(); im['a' if 'alpha' in k else 'r' if 'rough' in k else 'n' if 'nor' in k else 'm' if 'mask' in k else 'd' if 'diff' in k or 'd' not in im else 'x'] = n.image
            b0 = next((n for n in t.nodes if n.type=='BSDF_PRINCIPLED'), None)
            if b0 and b0.inputs['Base Color'].links:          # the texture the colour really comes from
                q = [b0.inputs['Base Color'].links[0].from_node]
                while q:
                    n = q.pop(0)
                    if n.type=='TEX_IMAGE' and n.image: im['d'] = n.image; break
                    q += [l.from_node for i_ in n.inputs for l in i_.links]
            inA = b0 is not None and 'a' not in im and bool(b0.inputs['Alpha'].links)
            if 'd' not in im: continue
            m['leafy'] = 1; t.nodes.clear(); N = t.nodes.new; L = t.links.new
            out = N('ShaderNodeOutputMaterial'); pr = N('ShaderNodeBsdfPrincipled'); tr = N('ShaderNodeBsdfTranslucent'); tp = N('ShaderNodeBsdfTransparent'); mx = N('ShaderNodeMixShader'); ma = N('ShaderNodeMixShader')
            d = N('ShaderNodeTexImage'); d.image = im['d']; hs = N('ShaderNodeHueSaturation'); hs.inputs['Hue'].default_value = hue; hs.inputs['Saturation'].default_value = sat; hs.inputs['Value'].default_value = val; L(d.outputs[0],hs.inputs['Color'])
            # each plant a little different
            oi = N('ShaderNodeObjectInfo'); mr = N('ShaderNodeMapRange'); mr.inputs[3].default_value = .7; mr.inputs[4].default_value = 1.25; L(oi.outputs['Random'],mr.inputs[0])
            g = N('ShaderNodeVectorMath'); g.operation='MULTIPLY'; L(hs.outputs[0],g.inputs[0]); g.inputs[1].default_value = tint; g2 = N('ShaderNodeVectorMath'); g2.operation='SCALE'; 
            if len(o.data.color_attributes):                  # a model with its colours in the vertices
                vc = N('ShaderNodeVertexColor'); vc.layer_name = o.data.color_attributes[0].name; g3 = N('ShaderNodeVectorMath'); g3.operation='MULTIPLY'; L(g.outputs[0],g3.inputs[0]); L(vc.outputs[0],g3.inputs[1]); g = g3
            L(g.outputs[0],g2.inputs[0]); L(mr.outputs[0],g2.inputs[3]); col = g2.outputs[0]
            th = N('ShaderNodeVectorMath'); th.operation='MULTIPLY'; L(col,th.inputs[0]); th.inputs[1].default_value = (1.35,1.55,.5); L(col,pr.inputs['Base Color']); L(th.outputs[0],tr.inputs[0]); pr.inputs['Roughness'].default_value = gloss; pr.inputs['Specular IOR Level'].default_value = spec
            if 'n' in im:
                q = N('ShaderNodeTexImage'); q.image = im['n']; q.image.colorspace_settings.name='Non-Color'; nm = N('ShaderNodeNormalMap'); L(q.outputs[0],nm.inputs[1]); L(nm.outputs[0],pr.inputs['Normal'])
            mx.inputs[0].default_value = glow; L(pr.outputs[0],mx.inputs[1]); L(tr.outputs[0],mx.inputs[2]); last = mx.outputs[0]
            if 'a' in im or inA:
                if 'a' in im: q = N('ShaderNodeTexImage'); q.image = im['a']; q.image.colorspace_settings.name='Non-Color'; al = q.outputs[0]
                else: al = d.outputs[1]
                st = N('ShaderNodeMath'); st.operation='GREATER_THAN'; st.inputs[1].default_value = .4; L(al,st.inputs[0]); L(st.outputs[0],ma.inputs[0]); L(tp.outputs[0],ma.inputs[1]); L(last,ma.inputs[2]); last = ma.outputs[0]
            L(last,out.inputs[0])
    return objs
lod = lambda k: (lambda n: n.endswith(f'LOD{k}'))

# ---------------------------------------------------------------- the land and the water
def axis(a, b, da, c, db): # fine in the middle (|x| < c)
    return np.r_[np.arange(a,-c,db), np.arange(-c,c,da), np.arange(c,b,db)]
X, Y = axis(-88,90,.11,31,.45), np.r_[np.arange(-30,-9,.3), np.arange(-9,16,.11), np.arange(16,90,.5)]
gx, gy = np.meshgrid(X,Y,indexing='ij'); gz = land(gx,gy); wet = 1-ss(.0,.45,gz-level(gy)); wet *= (np.abs(gx-xc(gy))<hw(gy)+3)
mesh('land', np.stack([gx,gy,gz],-1).reshape(-1,3), grid(len(X),len(Y)), ground(), attrs={'wet':wet})

# ---------------------------------------------------------------- the log, the old tree and its roots
LOG = [(-18,.2,4.0),(-15.5,.2,4.05),(-12.5,0,3.55),(-10,0,2.95),(-7,0,2.35),(-4,0,1.72),(-1,0,1.18),(1.9,0,.86),(4.4,0,1.16),(6.8,0,2.5),(9.2,0,4.35),(11.2,.1,5.9),(13.4,.2,7.1),(16,.3,7.95),(19.5,.4,8.45),(24,.5,8.6),(28,.5,8.3)]   # its axis
barkLog = bark('bark log','bark_willow_02',1.7,.42,(.74,.55,.38),.2,wet=.42)
barkOld = bark('bark old','bark_willow',2.6,.34,(.8,.66,.52),.36,wet=.6); barkRoot = bark('bark root','bark_brown_02',1.8,.12,(.36,.26,.17),.12,wet=.5); barkFar = bark('bark far','tree_bark_03',3.2,.2,(.17,.145,.105),.5)
log, LC = tube('log', LOG, lambda t: .98-.1*t, barkLog, step=.026, lump=.1, tile=2.1)
for i, (t, a, l) in enumerate(((.33,2.4,.7),(.47,-.6,.45),(.62,2.0,.9),(.55,3.4,.4))):   # stubs of branches
    c = LC[int(t*len(LC))]; d = np.array([.25,math.sin(a),math.cos(a)]); tube(f'stub{i}', [c+d*.7,c+d*(1+l*.5),c+d*(1+l)+[.12,0,0]], lambda u: .2*(1-.45*u), barkLog, step=.03, lump=.2, seed=i)
flakes = append('bark_debris_01', lambda n: n.endswith('LOD3'))
for o in flakes:
    for m_ in o.data.materials:
        if m_.get('wetbark'): continue
        m_['wetbark'] = 1
        b = next(n for n in m_.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); cc = b.inputs['Base Color'].links[0].from_socket; h = M.__new__(M); h.m,h.t,h.n,h.b = m_,m_.node_tree,m_.node_tree.nodes,b
        oi = h.n.new('ShaderNodeObjectInfo').outputs['Random']; c1 = h.mix(oi, h.tint(cc,(.42,.36,.28)), h.tint(cc,(.95,.76,.54))); w_ = h.step(.56,.66,h.math('ADD',h.math('MULTIPLY',h.up(),.25),h.math('MULTIPLY',h.noise(.9,5),.7)))
        m_.node_tree.links.new(h.mix(w_,c1,h.tint(c1,(.45,.55,.2))),b.inputs['Base Color'])
        for l in list(b.inputs['Roughness'].links): m_.node_tree.links.remove(l)
        m_.node_tree.links.new(h.mixf(h.noise(5,4),.22,.62),b.inputs['Roughness'])
def skin(o, n, s0, s1, keep=lambda p, n: np.ones(len(p),bool), lift=.16):
    me = o.data; N_ = len(me.vertices); v = np.empty(N_*3,np.float32); me.vertices.foreach_get('co',v); v = v.reshape(-1,3); nr = np.empty(N_*3,np.float32); me.vertex_normals.foreach_get('vector',nr); nr = nr.reshape(-1,3); k_ = len(me.polygons)
    f = np.empty(4,np.int32); me.polygons[0].vertices; sides = me.polygons[0].vertices[1]-me.polygons[0].vertices[0]; sides = abs(sides) if abs(sides)>1 else abs(me.polygons[0].vertices[2]-me.polygons[0].vertices[1])
    i = rs.randint(sides,N_-sides,n); i = i[keep(v[i],nr[i])]; T_ = v[i+sides]-v[i-sides]; T_ /= np.linalg.norm(T_,axis=1)[:,None]+1e-9
    for j, t in zip(i,T_):
        z = nr[j]+rs.normal(size=3)*lift*.5; y = t*rs.choice([-1,1])+rs.normal(size=3)*lift; y -= z*(y@z)/(z@z); y /= np.linalg.norm(y); z = z/np.linalg.norm(z); z -= y*(y@z); z /= np.linalg.norm(z); x = np.cross(y,z); sc_ = rs.uniform(s0,s1)
        q = bpy.data.objects.new('flake',flakes[rs.randint(len(flakes))].data); R_ = np.eye(4); R_[:3,0] = x*sc_*rs.uniform(.9,1.5); R_[:3,1] = y*sc_; R_[:3,2] = z*sc_*.8; R_[:3,3] = v[j]+nr[j]*rs.uniform(-.03,.05); q.matrix_world = Matrix(R_.tolist()); sc.collection.objects.link(q)
skin(log, 5200, .55, 1.35, lambda p, n: p[:,0]>-15)
TB = np.array([15.4,5.2,0.]); TB[2] = land(TB[0],TB[1])-.5
def flare(t, th, L):
    h = t*L; f = np.exp(-h/1.7); lob = sum(np.exp(-((np.angle(np.exp(1j*(th-a))))/w)**2)*k for a,w,k in ((.3,.3,1.1),(1.5,.28,.7),(2.5,.33,1.2),(3.5,.25,.8),(4.5,.34,1.3),(5.5,.27,.9)))
    return 1+f*(.2+1.25*lob)
oldt, _ = tube('old tree', [TB,TB+[.25,0,3],TB+[.75,.1,8],TB+[1.1,.3,16],TB+[1.6,.2,34]], lambda t: 1.35*(1-.45*t), barkOld, step=.075, lobes=flare, lump=.07, sides=230, tile=3.4)
rootpts = []
skin(oldt, 5200, 1., 2.1, lambda p, n: (p[:,2]<24)&(n[:,1]<.5))
def root(x, y, a, L, r0, depth, seed, lift=1.0):
    """A root that finds its way down the bank, half sunk, and forks."""
    q = np.array([x,y],float); P = []; n_ = max(7,int(L/.55)); w = seed*1.7; forks = sorted(rs.uniform(.15,.75,rs.randint(1,4)+(depth==0))) if depth<2 else []; f = 0
    for k in range(n_):
        t = k/(n_-1); z = float(land(*q)); g = nland(q[:1],q[1:],.7)[0]; r = r0*(1-.8*t); sink = .55-.9*ss(.75,1,t)
        P.append((q[0]+g[0]*r*sink,q[1]+g[1]*r*sink,z+g[2]*r*sink+lift*(1-t)**6+.05*math.sin(k*2.3+w)))
        dn = np.array([g[0],g[1]]); dn /= np.linalg.norm(dn)+1e-6; a += .5*math.sin(k*.62+w)*.7+.42*rs.normal(); want = math.atan2(dn[1],dn[0]); a += .22*math.sin(want-a); q = q+np.array([math.cos(a),math.sin(a)])*L/n_
        if f<len(forks) and t>=forks[f]: root(q[0],q[1],a+rs.choice([-1,1])*rs.uniform(.5,1.1),L*(1-t)*rs.uniform(.6,1.),r*rs.uniform(.5,.8),depth+1,seed*3+f+1,0); f += 1
        if z<float(level(q[1]))-.15: break
    if len(P)>4: tube(f'root{seed}.{depth}', P, lambda u: r0*(1-.8*u)+.012, barkRoot, step=max(.03,r0*.16), lump=.26, seed=seed, tile=1.8)
for i in range(11): a = -math.pi*(.16+.78*(i+.5)/11)+.3*(rs.rand()-.5); root(TB[0]+math.cos(a)*1.5,TB[1]+math.sin(a)*1.5,a,rs.uniform(7,14),rs.uniform(.2,.5),0,i+1)
for i in range(9): root(rs.uniform(9,20),rs.uniform(-3,2.5),-1.6+rs.normal()*.6,rs.uniform(3,7),rs.uniform(.08,.2),1,40+i,0)
for i in range(6): root(rs.uniform(-17,-9),rs.uniform(-3.5,0),-1.4+rs.normal()*.6,rs.uniform(3,6),rs.uniform(.08,.18),1,60+i,0)

# ---------------------------------------------------------------- trees behind, with their crowns
trunks = [(4.6,21,1.35,(.17,.02),1),(-9,17,.95,(.03,0),0),(-15,23,1.1,(-.03,0),0),(-1.5,27,1.0,(.12,.0),0),(12,26,1.05,(-.05,0),0),(20,19,1.2,(.05,0),0),(-22,20,1.2,(.02,0),0),(9,36,1.25,(.07,0),0),(-7,38,1.3,(.06,0),0),(17,40,1.3,(-.06,0),0),(27,31,1.4,(0,0),0),(-30,26,1.2,(.05,0),0),(-38,34,1.3,(-.03,0),0),(35,22,1.25,(.04,0),0),(43,33,1.3,(-.04,0),0)]
for _ in range(26): trunks.append((rs.uniform(-60,64), rs.uniform(22,42), rs.uniform(.5,1.05), (rs.normal()*.08,rs.normal()*.03), 0))
for _ in range(64): trunks.append((rs.uniform(-84,88), rs.uniform(42,88), rs.uniform(.7,1.5), (rs.normal()*.06,0), 0))
for i, (x,y,r,(lx,ly),hero) in enumerate(trunks):
    z = float(land(x,y))-.4; H = 38; b = rs.normal(size=2)*.9
    P = [(x,y,z),(x+lx*6+b[0]*.25,y,z+6),(x+lx*17+b[0],y,z+16),(x+lx*25,y+b[1],z+26),(x+lx*H*.95,y,z+H)]
    tube(f'trunk{i}', P, lambda t, r=r: r*(1-.5*t), barkOld if hero else barkFar, step=.1 if y<30 else .22, lobes=(lambda t,th,L: 1+np.exp(-t*L/1.6)*(.25+.7*(.5+.5*np.cos(th*5+1))**2)), lump=.09, seed=i, tile=3.3)
    for k in range(3):                                        # bare side branches
        h = rs.uniform(5,15); s = rs.choice([-1,1]); q = np.array([x+lx*h,y,z+h]); tube(f'br{i}.{k}', [q,q+[s*1.6,rs.normal()*.6,.7],q+[s*rs.uniform(3,5),rs.normal(),1.6+rs.rand()]], lambda t, r=r: r*.16*(1-.8*t), barkFar, step=.18, lump=.15, seed=k)
def no_trunk(objs):
    import bmesh
    for o in objs:
        bad = {i for i,m in enumerate(o.data.materials) if 'trunk' in m.name}; b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b,geom=[f for f in b.faces if f.material_index in bad],context='FACES'); b.to_mesh(o.data); b.free()
    return objs
canopy = no_trunk(leafy(append('tree_small_02', lambda n: n=='tree_small_02_LOD1'), (.5,.58,.34), .5, spec=.05, gloss=.8))
p = []; 
for _ in range(170):
    y = rs.uniform(22,80); vis = 33*(37+y)/37; p.append((rs.uniform(-.95,1.)*vis, y, float(land(0,y))*0+rs.uniform(9,19)+.17*y, rs.uniform(2.2,4.0)))
for x,y,z,s in ((-13,9,5.5,1.9),(-18,11,4,2.3),(-8,14,7.5,2.1),(-21,7,6,2.2),(23,10,7,2.2),(-3,16,9,2.)): p.append((x,y,z,s))
p = np.array(p); scatter('canopy', canopy, p[:,:3], np.tile([0,0,1.],(len(p),1))+rs.normal(size=(len(p),3))*.25, p[:,3])

# ---------------------------------------------------------------- stones
rocks = append('rock_moss_set_01')+append('rock_moss_set_02'); boulder = append('boulder_01', lod(1))
for o in rocks+boulder:
    for m in {m for m in o.data.materials if m}:
        if m.get('mossy'): continue
        m['mossy'] = 1; t = m.node_tree; b = next(n for n in t.nodes if n.type=='BSDF_PRINCIPLED'); c = b.inputs['Base Color']; h = M.__new__(M); h.m, h.t, h.n, h.b = m, t, t.nodes, b
        up = h.up(); w = h.step(.5,.66,h.math('ADD',h.math('MULTIPLY',up,.36),h.math('MULTIPLY',h.noise(1.1,5),.62))); src = c.links[0].from_socket
        zz = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(h.pos(),zz.inputs[0]); dark = h.tint(src,(.42,.37,.3)); t.links.new(h.mix(w,dark,moss_col(h)),c)
        for l in list(b.inputs['Roughness'].links): t.links.remove(l)
        t.links.new(h.mixf(w,.28,.95),b.inputs['Roughness'])
dim = lambda o: max(o.dimensions.x,o.dimensions.y)
R = [(-8.4,-1.6,3.9,0),(-4.6,-3.4,2.2,-1),(-2.2,-4.6,1.6,-1),(1.6,-6.2,3.3,-1),(8.3,-1.1,2.0,3),(-2.6,-9.5,2.6,-1),(6.4,-10.2,2.4,-1),(-4.4,-5,1.7,8),(11.6,-3.6,2.7,9),(4.6,.9,1.6,10),(-6,2.2,1.9,7),
     (-.6,9.6,3.0,1),(6.2,10.2,3.6,4),(1.0,11.8,2.2,2),(5.6,13,2.6,0),(.9,13.6,2.6,5),(-2.6,8.2,2.4,3),(7.9,8.2,2.8,6),(3.1,11.6,1.1,9),(-9.8,-4.6,3.1,11),(12.9,-6.6,3.0,12),(4.4,-15,3.2,7),(-12,-9,3.6,2),(9.5,15,2.2,1),(-3.4,13.6,2.6,4)]
rp = []; rockobjs = []
for x,y,s,i in R:
    o = rocks[i%len(rocks)] if i>=0 else boulder[0]; z = float(land(x,y)); q = bpy.data.objects.new('rock',o.data); sc.collection.objects.link(q); k = s/dim(o); q.scale = (k,k,k*(.8+.3*rs.rand())); q.rotation_euler = (rs.normal()*.12,rs.normal()*.12,rs.rand()*6.3); q.location = (x,y,max(z,float(level(y))-.45)+(.1 if i>=0 else .02)*s); rp.append((x,y,s)); rockobjs.append(q)
for k_ in range(7):
    y = 9.6+3.7*k_/6; x = float(xc(y))+rs.uniform(-1,1)*float(hw(y))*.95; s = rs.uniform(.8,1.7); q = bpy.data.objects.new('fallrock',boulder[0].data if k_%2 else rocks[k_%len(rocks)].data); sc.collection.objects.link(q); k = s/dim(boulder[0] if k_%2 else rocks[k_%len(rocks)]); q.scale=(k,k,k*.8); q.rotation_euler=(0,0,rs.rand()*6); q.location=(x,y,float(level(y))+.02*s); rockobjs.append(q)
n = 420; px, py = rs.uniform(-31,33,n), rs.uniform(-16,24,n); d = np.abs(px-xc(py))-hw(py); ok = (d>-2.4)&(d<1.1); s = rs.uniform(.25,1.1,n)**1.4
scatter('stones', rocks, np.stack([px,py,np.maximum(land(px,py),level(py)-.5)-.08*s],1)[ok], nland(px,py)[ok], s[ok]/2.3)

# ---------------------------------------------------------------- water
wy = np.r_[np.arange(-31,-13,.16), np.arange(-13,4,.045), np.arange(4,9.3,.07), np.arange(9.3,13.7,.03), np.arange(13.7,42,.18)]; wx = np.r_[np.arange(-40,-15,.25), np.arange(-15,16,.045), np.arange(16,44,.25)]; vx, vy = np.meshgrid(wx,wy,indexing='ij')
near = np.zeros_like(vx)
for x,y,s in rp: near = np.maximum(near, np.exp(-(((vx-x)/(s*.62))**2+((vy-y+.15*s)/(s*.6))**2)**2*1.1))
fall = ss(9.4,10.2,vy)*(1-ss(13,13.6,vy)); fine = fbm(vx*9+1.5*fbm(vx*2.3,vy*2,3),vy*1.9,5); steep = np.clip(np.gradient(level(wy),wy)/1.0,0,1)[None]
fl = vy+1.1*fbm(vx*.35,vy*.35,3); rip = .075*fbm(vx*1.1+fl*.2,fl*1.9,4)+.05*fbm(vx*2.8,fl*4.4,3)*(1+2*near); streak = fbm(vx*3.4,vy*.55,4)
ridge = lambda x, y, o: 1-np.abs(fbm(x,y,o))*2.2
near2 = np.zeros_like(vx)                                      # the stream piles up before a stone and breaks behind it
for x,y,s in rp: near2 = np.maximum(near2, np.exp(-(((vx-x)/(s*.9))**2+((vy-y+.9*s)/(s*1.5))**2)))
tb = np.clip(.3+.7*ss(-.15,.35,fbm(vx*.3+7,vy*.22,3))+.8*near2,0,1.4); bx, by = vx+.5*fbm(vx*.5,vy*.5+5,3), fl+.6*fbm(vx*.7+9,vy*.6,3)
w1, w2, w3 = ridge(bx*.55,by*1.1,3), ridge(bx*1.6+3,by*2.7,3), ridge(bx*4.3,by*6.1+2,3); wave = tb*(.24*w1+.15*w2+.035*w3)*(1-fall)
vz = level(vy)+wave-.2+rip*(1-fall*.5)+.16*near*(.5+fbm(vx*2,vy*2,3))+fall*.3*streak
w4 = ridge(bx*9.5+1,by*5.2,3); crest = ss(.62,.95,.3*w1+.3*w2+.4*w4)*ss(.5,1.1,tb)*ss(.0,.45,fbm(vx*13,fl*6.1,4)+.1)
fall2 = fbm(vx*13+2.2*fbm(vx*2,vy*3,3),vy*4.6,5)
foam = np.clip(crest*.8+fall*ss(-.45,.2,fine+.1)*ss(-.45,.15,fall2+.1)*ss(-.6,.1,streak+.2)*.8+np.clip(near-.15,0,1)*ss(.1,.6,fbm(vx*9.6,fl*7.2,4)+.12)*.5+ss(.3,.62,fbm(vx*.9+3,fl*3.1,5))*.4+.8*np.exp(-((vy-8.9)/.7)**2)*(np.abs(vx-xc(vy))<hw(vy)+1)*ss(-.2,.3,fbm(vx*2.4,vy*2.4,4)+.2),0,1)
m = M('water'); fo = m.node('ShaderNodeAttribute',attribute_name='foam').outputs[2]; br = m.step(.52,1.02,m.math('ADD',m.math('MULTIPLY',fo,.8),m.math('MULTIPLY',m.noise(9,8,rough=.75),.5)))
m.bump(m.math('ADD',m.noise(2.6,8,rough=.68),m.math('MULTIPLY',m.noise(9,5,rough=.6),.3)),.1,1.)
mesh('water', np.stack([vx,vy,vz],-1).reshape(-1,3), grid(len(wx),len(wy)), m.set(m.mix(br,m.mix(m.noise(.5,4),(.0035,.0045,.0022),(.011,.009,.0045)),(.4,.43,.4)), m.mixf(br,.05,.45), IOR=1.33, Specular_Tint=(1,.93,.76)), attrs={'foam':foam})

# ---------------------------------------------------------------- plants
def spots(n, x0, x1, y0, y1, f=None, steep=.45, wetgap=.25, road=1.15):
    x, y = rs.uniform(x0,x1,n), rs.uniform(y0,y1,n); z = land(x,y); nn = nland(x,y); ok = (z>level(y)+wetgap)&(nn[:,2]>steep)&((np.abs(y-.3)>road)|(np.abs(x)<12))
    if f is not None: ok &= rs.rand(n)<f(x,y)
    return np.stack([x,y,z],1)[ok], nn[ok]
upish = lambda n, k: (lambda v: v/np.linalg.norm(v,axis=1,keepdims=True))(n*k+np.array([0,0,1.])*(1-k)+rs.normal(size=n.shape)*.1)
moss = append('moss_01', lod(1)); tall = [o for o in moss if 'tall' in o.name] or moss
mossf = lambda x,y: .05+.95*np.where(np.asarray(x)<0,ss(-.5,-.15,fbm(x*.55+2,y*.55,4)),ss(-.02,.2,fbm(x*.55+2,y*.55,4)))
for (n,x0,x1,y0,y1) in ((300000,-31,-6,-13,5),(300000,6,32,-13,5),(110000,-34,36,4,14)):
    p, nn = spots(n,x0,x1,y0,y1,mossf,.3,.05,1.1); scatter('moss',moss,p-.02*nn,nn*.8+[0,0,.3]+rs.normal(size=nn.shape)*.25,rs.uniform(5,11,len(p)))
for q in rockobjs:                                           # tufts on the tops of the stones
    me = q.data; n_ = len(me.vertices); v = np.empty(n_*3,np.float32); me.vertices.foreach_get('co',v); nr = np.empty(n_*3,np.float32); me.vertex_normals.foreach_get('vector',nr); MW = np.array(q.matrix_basis if q.matrix_basis else Matrix()); from mathutils import Euler
    MW = np.array(Matrix.LocRotScale(q.location,q.rotation_euler,q.scale)); v = v.reshape(-1,3)@MW[:3,:3].T+MW[:3,3]; nr = nr.reshape(-1,3)@MW[:3,:3].T; nr /= np.linalg.norm(nr,axis=1)[:,None]+1e-9
    ok = np.where((nr[:,2]>.45)&(v[:,2]>level(v[:,1])+.18)&(fbm(v[:,0]*.9+3,v[:,1]*.9,3)+.5*nr[:,2]>.22))[0]
    if len(ok): c_ = int(min(5200,520*q.scale.x**2*3)); k_ = rs.choice(ok,c_); jit = rs.normal(size=(c_,3))*.07; scatter('rockmoss',moss,v[k_]+jit-nr[k_]*.03,nr[k_]+rs.normal(size=(c_,3))*.35,rs.uniform(3,6,c_))
leafy(moss,(1.25,1.25,.7),.3,sat=.9)
# moss on top of stones and along the log's flanks
rng = np.linspace(0,len(LC)-1,len(LC)).astype(int); k = rs.choice(rng,26000); T = np.gradient(LC,axis=0); T /= np.linalg.norm(T,axis=1)[:,None]; side = np.cross(T,[0,0,1.]); side /= np.linalg.norm(side,axis=1)[:,None]; upv = np.cross(side,T)
a = rs.choice([-1,1],26000)*rs.uniform(.25,1.5,26000); nn = np.cos(a)[:,None]*upv[k]+np.sin(a)[:,None]*side[k]; c = LC[k]; m_ = fbm(c[:,0]*.55+5,a*.9,4)+.9*ss(-6.5,-10.5,c[:,0])+.55*ss(10,13,c[:,0]); ok = m_>.3; scatter('logmoss',moss,(c+nn*.97)[ok],nn[ok]+rs.normal(size=nn[ok].shape)*.3,rs.uniform(4,9,ok.sum()))
ferns = leafy(append('fern_02'),(.9,1,.6),.45); brk = glb(D+'bracken.glb'); brm = [o for o in brk if o.type=='MESH']
for o in brm: o.data.transform(o.matrix_world); o.matrix_world = Matrix()
bb = np.array([v.co[:] for o in brm for v in o.data.vertices]); BH = bb[:,2].max(); leafy(brm,(1.15,1.0,.7),.45,hue=.47,sat=.85)
for o in brk: bpy.data.objects.remove(o) if o.type!='MESH' else sc.collection.objects.unlink(o) if o.name in sc.collection.objects else None
def bracken(p, n, h, yaw=None):
    for o in brm: scatter('bracken.'+o.name,[o],p,n,np.asarray(h)/BH,yaw)
sh2 = leafy(append('shrub_02',lod(1)),(.9,1,.6),.45); sh4 = leafy(append('shrub_04',lod(1)),(.9,1,.6),.45); sh3 = leafy(append('shrub_03',lod(0)),(.9,1,.6),.45); nett = leafy(append('nettle_plant',lambda n: n.endswith('LOD1') and 'tall' in n),(.9,1,.6),.45); peri = leafy(append('periwinkle_plant',lod(1)),(.55,.8,.35),.4); weed = leafy(append('weed_plant_02',lod(1)),(.9,1,.6),.4); sor = leafy(append('shrub_sorrel_01'),(.9,1,.6),.45)
openv = lambda x,y,w: ss(0,w,np.abs(x-xc(y))-hw(y)-.4)
for objs,n,x0,x1,y0,y1,s0,s1,wv in ((sh2,300,-46,52,20,56,.9,1.9,12),(sh4,2600,-34,40,3.5,34,3,7,1),(nett,1900,-28,34,4.5,30,5,10,2),(ferns,900,-38,44,5,48,1.6,3.6,3),(sh3,1300,-34,40,6,40,4,8,3),(weed,3200,-26,30,2.6,24,3,7,.3),(ferns,420,-16,20,3,16,.9,1.9,.3)):
    p, nn = spots(n,x0,x1,y0,y1,lambda x,y: ss(-.35,.15,fbm(x*.16+n,y*.16,3))*openv(x,y,wv)); scatter('under',objs,p-[0,0,.05],upish(nn,.25),rs.uniform(s0,s1,len(p)))
p, nn = spots(620,-32,38,6,40,lambda x,y: openv(x,y,6)); bracken(p,upish(nn,.2),rs.uniform(1.8,3.8,len(p)))
for objs,n,x0,x1,y0,y1,s0,s1 in ((sor,900,-31,-5,-7,4,7,13),(sor,900,7,33,-7,4,6,11),(weed,620,7,33,-7,4,5,9),(nett,520,-34,-8,1.6,6,9,16),(sh4,520,-34,-8,1.8,7,9,16),(nett,300,17,36,1.8,7,8,14),(ferns,160,17,36,2,8,2,4)):
    p, nn = spots(n,x0,x1,y0,y1,lambda x,y: ss(-.3,.3,fbm(x*.4+n,y*.4,3)),.3); scatter('near',objs,p-[0,0,.04],upish(nn,.45),rs.uniform(s0,s1,len(p)))
H = np.array([(-14.8,2.6,6.6,.3),(-12.4,3.4,6.2,-.2),(-10.6,3.0,5.4,.5),(-16.8,1.8,6.0,1.2),(-9.2,4.2,5.0,-.6),(-13.6,4.8,7.2,2.),(-7.6,5.2,4.6,.2),(9.4,6.2,4.4,2.6),(11.2,7.6,4.8,3.4),(-18,3.4,7.4,.8),(-21,3.2,6.4,.1),(-24,4.4,7.0,-.4),(-27.5,3.,6.2,.9),(-31,4,7.2,.3),(20.5,3.6,5.6,2.9),(23.6,4.6,6.6,3.3),(27,3.4,6.0,2.5),(30.5,4.6,7.,3.1)]); bracken(np.stack([H[:,0],H[:,1],land(H[:,0],H[:,1])-.1],1),np.tile([.12,-.3,1.],(len(H),1)),H[:,2],H[:,3])
F = np.array([(-7.6,-21.5,4.6,.2),(-5.2,-23,4.0,1.1),(-9.2,-19.5,5.0,2.2),(-6.4,-18,4.2,3.3)]); bracken(np.stack([F[:,0],F[:,1],np.array([.6,.9,.8,.1])],1),np.tile([.25,-.1,1.],(4,1)),F[:,2],F[:,3])   # out of focus, close to the lens
lv = glb(D+'oak-leaf-litter-lod1.glb'); lm = [o for o in lv if o.type=='MESH']
for o in lm: o.data.transform(o.matrix_world); o.matrix_world = Matrix(); sc.collection.objects.unlink(o)
lw = max(np.ptp([v.co.x for v in o.data.vertices]) for o in lm); p, nn = spots(2600,-31,34,-12,6,None,.25,.05,.9); scatter('litter',flakes,p+nn*.03,nn+rs.normal(size=nn.shape)*.35,rs.uniform(.35,1.,len(p)))
twig = append('dry_branches_medium_01'); p, nn = spots(420,-31,34,-12,6,None,.25,.05,1.2); scatter('twigs',twig,p+nn*.03,nn+rs.normal(size=nn.shape)*.3,rs.uniform(.6,1.6,len(p)))
p, nn = spots(130,-30,34,-11,4,lambda x,y: .25+.75*ss(-.1,.3,fbm(x*.3+9,y*.3,3)),.3,.05,1.1); scatter('leaves',lm,p+nn*.04,nn,rs.uniform(1.5,2.4,len(p))/lw)
for o in lm:
    for m in o.data.materials:
        for b in [n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED']:
            c = b.inputs['Base Color'].links[0].from_socket; h = M.__new__(M); h.m,h.t,h.n,h.b = m,m.node_tree,m.node_tree.nodes,b; m.node_tree.links.new(h.tint(c,(.26,.18,.12)),b.inputs['Base Color'])

# ---------------------------------------------------------------- the truck (a stand-in for the live one)
LAYERS = len(sys.argv)>4 and sys.argv[4]=='layers'
tr = [] if LAYERS else glb(D+'truck.glb'); hold = bpy.data.objects.new('truck',None); sc.collection.objects.link(hold)
for o in tr:
    if o.parent is None: o.parent = hold
i = int(np.argmin(np.abs(LC[:,0]+6.25))); t = T[i]; hold.scale = (22.2,)*3; hold.rotation_euler = (0,-math.atan2(t[2],t[0]),0); hold.location = Vector(LC[i]+upv[i]*1.0)
m = M('mushroom'); m.set((.75,.68,.55),.6,Subsurface_Weight=.3); mm = m.m
for x,y,h in ((-12.5,-.95,1.15),(-11.9,-1.15,.95),(-12.7,.5,.85)):
    z = float(max(land(x,y), 3.6)); a = np.linspace(0,1.5,14); c = .36*h
    tube('stem',[(x,y,z-.3),(x+.03,y,z+h*.5),(x,y,z+h)],lambda t: .045*h,mm,step=.03)
    prof = np.r_[np.stack([c*np.sin(a)**.8,c*.55*np.cos(a)],1),[[c*.9,-.02*c],[.05,.1*c]]]; th = np.linspace(0,6.2832,40); v = np.stack([x+prof[:,:1]*np.cos(th),y+prof[:,:1]*np.sin(th),z+h+np.repeat(prof[:,1:],40,1)],-1); mesh('cap',v.reshape(-1,3),grid(len(prof),40),mm)

# ---------------------------------------------------------------- light, lens, render
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = next(n for n in nt.nodes if n.type=='BACKGROUND'); e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(D+'mossy_forest.hdr'); mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value = (0,0,1.2)
nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],bg.inputs[0]); bg.inputs[1].default_value = 1.0; lp = nt.nodes.new('ShaderNodeLightPath'); mr_ = nt.nodes.new('ShaderNodeMapRange'); mr_.inputs[3].default_value = 1.; mr_.inputs[4].default_value = .12; nt.links.new(lp.outputs['Is Glossy Ray'],mr_.inputs[0]); nt.links.new(mr_.outputs[0],bg.inputs[1])   # the stream mirrors trees more than sky
def area(name, loc, to, size, power, col):
    l = bpy.data.lights.new(name,'AREA'); l.size = size; l.energy = power; l.color = col; o = bpy.data.objects.new(name,l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
sun = bpy.data.lights.new('sun','SUN'); sun.energy = 27; sun.angle = .03; sun.color = (1,.92,.77); so = bpy.data.objects.new('sun',sun); sc.collection.objects.link(so); so.rotation_euler = (-Vector((.5,.62,.6))).to_track_quat('-Z','Y').to_euler()
area('rim',(30,24,24),(1,1,3),7,80000,(1,.84,.52))
area('glade',(26,58,30),(4,20,6),16,70000,(1,.9,.68))
for x_,y_,z_,s_,e_ in ((-14,40,26,7,9000),(3,46,20,5,7000),(16,38,30,8,12000),(26,30,22,5,6000),(-28,34,34,9,11000),(6,20,40,10,12000),(-8,8,44,8,8000)):
    gl = area('gap',(x_,y_,z_),(0,-5,0),s_,e_*1.6,(1,.98,.88)); gl.visible_diffuse = gl.visible_transmission = False   # the open sky, only as the wet things mirror it
sk = area('sky',(0,-6,34),(0,2,0),64,19000,(1,.96,.84)); sk.visible_glossy = False
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera = co
d = 37.2; co.location = (0,-d,3.75+d*math.tan(.1)); co.rotation_euler = (math.pi/2-.1,0,0); cam.sensor_fit = 'HORIZONTAL'; cam.angle = 2*math.atan(33/2/d); cam.clip_end = 400
cam.dof.use_dof = True; cam.dof.focus_distance = d; cam.dof.aperture_fstop = .22
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = W; r.resolution_y = round(W*941/1672); c = sc.cycles; c.samples = SPP; c.use_denoising = True; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.max_bounces = 7; c.transparent_max_bounces = 24; c.transmission_bounces = 4; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 4
sc.view_layers[0].use_pass_z = True; sc.view_layers[0].use_pass_mist = True; w.mist_settings.start = 37; w.mist_settings.depth = 100; w.mist_settings.falloff = 'LINEAR'; r.image_settings.media_type = 'MULTI_LAYER_IMAGE'; r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; r.image_settings.color_depth = '16'; r.filepath = OUT; r.use_persistent_data = False
water = bpy.data.objects['water']; water.pass_index = 1; sc.view_layers[0].use_pass_object_index = True
for o in bpy.data.objects:
    if o.name.startswith(('bracken','canopy','under','near')): o.pass_index = 2
    if o.name.startswith('canopy') or (o.name.startswith(('tree','trunk','under')) and o.location.y>18): o.visible_shadow = False   # the sun comes through
print('objects',len(bpy.data.objects),'meshes',sum(len(m.polygons) for m in bpy.data.meshes)//1000,'k faces',flush=True)
if len(sys.argv)>4 and sys.argv[4]=='crop':
    r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = (float(q) for q in sys.argv[5].split(','))
if not LAYERS:
    bpy.ops.render.render(write_still=True); print('DONE',flush=True)
else:
    """Slices along the view, each seen straight on (no perspective), with its depth: the game rebuilds their shape."""
    import json, time
    Q = float(sys.argv[5]); only = sys.argv[6].split(',') if len(sys.argv)>6 else None; PIT = .1; cam.type = 'ORTHO'; cam.dof.use_dof = False; r.film_transparent = True; r.use_persistent_data = True
    DIST = 70.; man = []
    SL = [('f',-30,-11.5),('a',-11.5,-1.35),('b',-1.35,2.2),('c',2.2,7.5),('d',7.5,15),('e',15,27),('g',27,46),('h',46,110)]
    for n_,y0,y1 in SL:
        ya = max(y0,-26); k = (37.2+max(ya,-26))/37.2; kb = (37.2+min(y1,92))/37.2; x0, x1 = -8-20.6*kb-1, 9+20.6*kb+1; x0, x1 = max(x0,-84), min(x1,86)
        top = 7.65+.15*(37.2+min(y1,92))+1.2; bot = {'f':-3.,'a':-3.6,'b':-2.6,'c':-2.2,'d':-1.6}.get(n_,0.)
        # the slice's own plane: through (0, ym, 0)
        ym = {'f':-20,'a':-5,'b':0,'c':4,'d':10,'e':20,'g':34,'h':60}[n_]; PIT = math.atan((7.65-(1. if ym<12 else 4.5))/(37.2+ym)); F = np.array([0,math.cos(PIT),-math.sin(PIT)]); Uv = np.array([0,math.sin(PIT),math.cos(PIT)])   # the angle the game's camera sees it from
        O = np.array([0,ym,0.]); v0 = float((np.array([0,ym,bot])-O)@Uv)-.3; v1 = float((np.array([0,ym,top])-O)@Uv)+.3
        ppm = 56/((37.2+ym)/37.2)*Q*{'f':.4,'a':1,'b':1,'c':1,'d':.75}.get(n_,.65); w_, h_ = int(round((x1-x0)*ppm/8)*8), int(round((v1-v0)*ppm/8)*8)
        cen = O+np.array([(x0+x1)/2,0,0])+Uv*(v0+v1)/2; co.location = cen-F*DIST; co.rotation_euler = (math.pi/2-PIT,0,0); cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = x1-x0; r.resolution_x, r.resolution_y = w_, h_
        y0, y1 = y0-.25, y1+.6   # neighbours look down at other angles: a little of each other, no gap
        cam.clip_start = DIST+(y0-ym)*math.cos(PIT); cam.clip_end = DIST+(y1-ym)*math.cos(PIT); man.append(dict(name=n_,pitch=PIT,x0=x0,x1=x1,v0=v0,v1=v1,y=ym,near=(y0-ym)*math.cos(PIT),far=(y1-ym)*math.cos(PIT),dist=DIST,w=w_,h=h_))
        if only and n_ not in only: continue
        t0 = time.time(); r.filepath = f'{OUT}_{n_}.exr'; bpy.ops.render.render(write_still=True); print('SLICE',n_,w_,h_,round(time.time()-t0),'s',flush=True)
    json.dump(dict(slices=man),open(OUT+'.json','w')); xs = np.arange(-34,36.01,.25); json.dump(dict(x=[float(x) for x in xs],land=[round(float(v),3) for v in land(xs,np.full(len(xs),.3))],log=[[round(float(a),3),round(float(b+1.0),3)] for a,b in LC[::12,[0,2]]]),open(OUT+'_road.json','w')); print('DONE',flush=True)
