// Boxes, rods and hoops for the rooms of hall.js: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
export const V=(...a)=>new T.Vector3(...a),pi=Math.PI
export function pieces(scene,mat){
 let root=scene
 const group=(name,x=0,y=0,z=0)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);scene.add(g);root=g;return g}
 const put=(g,m,x,y,z)=>{const a=new T.Mesh(g,mat(m));a.name=m;a.position.set(x,y,z);root.add(a);return a}
 function box(m,x,y,z,w,h,d,r=0){return put(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),m,x,y,z)}
 function rod(m,a,b,r,s=r,n=24){const u=V(...a),v=V(...b),q=v.clone().sub(u),o=put(new T.CylinderGeometry(s,r,q.length(),n),m,...u.lerp(v,.5).toArray());o.quaternion.setFromUnitVectors(V(0,1,0),q.normalize());return o}
 const cyl=(m,x,y,z,r,h,t=r,n=36)=>rod(m,[x,y,z],[x,y+h,z],r,t,n)
 const hoop=(m,x,y,z,r,t,n=56)=>put(new T.TorusGeometry(r,t,10,n),m,x,y,z)
 return {box,group,put,rod,cyl,hoop,scene,mat}
}
