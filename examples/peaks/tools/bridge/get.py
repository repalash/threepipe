"""The scans scene.py is built from, into a/: Poly Haven (CC0), by its API, and the game's own models."""
import json,urllib.request,os,sys
from concurrent.futures import ThreadPoolExecutor as P
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'a/'); H={'User-Agent':'curl/8'}
def j(u): return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=40))
def dl(u,p):
    if os.path.exists(p): return 0
    os.makedirs(os.path.dirname(p),exist_ok=True); b=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=170).read(); open(p,'wb').write(b); return len(b)
def model(a,res='2k'):
    try:
        f=j('https://api.polyhaven.com/files/'+a)['blend']; res=res if res in f else '1k'; x=f[res]['blend']; n=dl(x['url'],D+a+'/'+a+'.blend')
        for k,v in x.get('include',{}).items(): n+=dl(v['url'],D+a+'/'+k)
        return a+' %.0fMB'%(n/1e6)
    except Exception as e: return a+' ERR '+str(e)[:80]
def tex(a,res='2k'):
    try:
        f=j('https://api.polyhaven.com/files/'+a); n=0
        for m,o in(('Diffuse','diff'),('nor_gl','nor'),('Rough','rough'),('Displacement','disp')):
            if m in f: v=f[m][res].get('jpg') or f[m][res]['png']; n+=dl(v['url'],D+'tex/'+a+'_'+o+'.'+v['url'].rsplit('.',1)[1])
        return a+' %.0fMB'%(n/1e6)
    except Exception as e: return a+' ERR '+str(e)[:80]
M='root_cluster_01 root_cluster_02 pine_roots single_root tree_stump_01 tree_stump_02 dead_tree_trunk_02 rock_moss_set_01 rock_moss_set_02 boulder_01 fern_02 nettle_plant periwinkle_plant shrub_01 shrub_02 shrub_03 shrub_04 shrub_sorrel_01 moss_01 weed_plant_02 bark_debris_01 fir_sapling dry_branches_medium_01 dandelion_01 grass_medium_02 tree_small_02'.split()
T='bark_willow bark_willow_02 pine_bark tree_bark_03 bark_brown_02 jolcham_oak_bark_01 mud_forest brown_mud_leaves_01 forest_leaves_04 forest_leaves_03 mossy_rock forrest_ground_03 river_small_rocks moss_wood red_mud_stones'.split()
with P(10) as e:
    r=[e.submit(model,a) for a in M]+[e.submit(tex,a) for a in T]
    for x in r: print(x.result(),end='; ',flush=True)
h=j('https://api.polyhaven.com/files/mossy_forest')['hdri']['2k']['hdr']['url']; print('hdri',dl(h,D+'mossy_forest.hdr'))

A='https://files.threepipe.org/a/'
for u,n in (('a8cb50d804657225/Grove07-LOD1.glb','truck.glb'),('aabc72928adc2414/bracken.glb','bracken.glb'),('0388ba06f58e420d/oak-leaf-litter-lod1.glb','oak-leaf-litter-lod1.glb')): print(n,dl(A+u,D+n))
