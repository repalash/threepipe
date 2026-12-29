// Meridian 03 · a twelve-second camera and light study. Import from the studio root.
import * as T from '../vendor/threepipe.mjs'
import {createOptics} from '../optics.js?v=58'
import {recipe} from '../recipes.js?v=58'
import {stageSample,subjects} from '../catalogue.js?v=58'
import {film} from '../film.js?v=48'
export async function buildMotion(width=1280,height=720){
 const vertical=height>width
 const surface=document.createElement('canvas'),canvas=document.createElement('canvas')
 canvas.width=width;canvas.height=height
 const ctx=canvas.getContext('2d',{alpha:false})
 const [opt,gltf]=await Promise.all([createOptics(surface),new T.GLTFLoader().loadAsync(new URL('../subjects/meridian.glb',import.meta.url).href)])
 const {renderer,scene,camera,root,setup,prepare}=opt
 const watch=gltf.scene,finishes=[]
 await stageSample(watch,subjects.find(q=>q.id==='watch'),finishes)
 const V=T.Vector3,bounds=new T.Box3().setFromObject(watch,true)
 const d=bounds.max.y-bounds.min.y,center=new V(0,d/2,0)
 watch.position.copy(center).sub(bounds.getCenter(new V()));root.add(watch)
 watch.updateMatrixWorld()
 const second=watch.getObjectByName('Vermilion')
 renderer.setSize(width,height,false)
 const pi=Math.PI,rad=pi/180
 const sat=v=>Math.max(0,Math.min(1,v))
 const ease=t=>.5-.5*Math.cos(pi*sat(t))
 const mix=(x,y,u)=>x+(y-x)*u
 let finish=-1,first=true,section=-1
 const rigs=[32,33,30,30].map(i=>recipe(i))
 function frame(time,clean=true){
   const t=vertical?(time<1?8.25+time*1.48:time<2?(.36+(time-1)*1.94):time<3?(2.75+(time-2)*1.94):time<4.5?(4.75+(time-3)*1.82):7.5+(time-4.5)*2.99):time
   const j=t<2.5?0:t<4.75?1:t<7.5?2:3
   const cuts=[0,2.5,4.75,7.5,12],u=sat((t-cuts[j])/(cuts[j+1]-cuts[j]))
   const v=mix(u,ease(u),.44)
   const index=j===2?(u<.32?0:u<.54?1:u<.76?2:3):0
   const changed=first||index!==finish||j!==section
   if(finish!==index){
      watch.traverse(m=>{const choice=m.userData._variantMaterials?.[finishes[index]];if(choice)m.material=choice.material})
      prepare(watch);finish=index
   }
   if(second)second.rotation.z=-2*pi*Math.floor(t*8)/480
   const rig=rigs[j],lights=rig.lamps
   let a,b,roll,h,x,y,z,shift=0
   // All target coordinates and the view height are in millimetres.
   if(j===0){
     a=mix(-31,-11,v);b=mix(-11,-4,v);roll=mix(-12,-3,v)
     h=mix(13,22,v);x=mix(-4,1,v);y=mix(9.4,5.2,v);z=2.5
     rig.bg='#122324';rig.ambient=.14+.26*ease(u*2.2);rig.exposure=-1.35+1.12*ease(u*2.6)
     Object.assign(lights[0],{angle:mix(-14,59,u),elevation:9,w:.126,h:1.8,dist:1.34,ev:1.42,roll:-19})
     lights[4].ev=-3+2.1*ease(u*2)
   }else if(j===1){
     a=mix(84,57,v);b=mix(14,-7,v);roll=mix(24,16,v)
     h=mix(14,17,v);x=mix(21.7,18.1,v);y=mix(-4.6,3.5,v);z=0
     rig.bg='#0c191c';rig.surface='plain';rig.exposure=-.63;rig.ambient=.2
     Object.assign(lights[1],{angle:mix(161,88,v),elevation:12,w:.18,roll:-23,ev:1.9})
     Object.assign(lights[3],{angle:44,elevation:32,ev:2.3})
   }else if(j===2){
     a=0;b=0;roll=mix(8,0,ease(u*1.5));h=mix(24,46,1-Math.pow(1-u,2.5));x=0;y=0;z=2
     rig.bg=['#182827','#827463','#0e1521','#453329'][index];rig.ambient=.56
     rig.exposure=-.31;lights[1].angle=mix(-36,40,u);lights[1].elevation=5;lights[1].ev=-.78
   }else{
     const f=1-Math.pow(1-u,3.2)
     a=mix(46,23,f);b=mix(8,15,f);roll=0
     h=mix(57,87,f);x=0;y=0;z=mix(-10,-24,f);shift=mix(0,-.2,ease(u*2))
     rig.bg='#142728';rig.sheen=.32;rig.textureAmount=.14;rig.ambient=.46;rig.exposure=-.47
     Object.assign(lights[1],{angle:mix(-75,4,ease(u*1.55)),elevation:7,w:.115,ev:.36,roll:14})
     lights[2].ev=.12+.52*Math.sin(pi*u)
   }
   if(j!==3)rig.sheen=0
   if(vertical){
      if(j===0){h*=1.65;x*=.5}
      if(j===1){h*=1.85;y*=.4}
      if(j===2){h*=1.52}
      if(j===3){
         const hero=time<1
         const move=hero?ease(time):ease((time-4.5)*.93)
         a=hero?mix(34,13,move):mix(44,23,move)
         b=hero?mix(10,18,move):mix(6,14,move)
         h=hero?mix(109,85,move):mix(88,115,move)
         x=hero?mix(-8,-4,move):mix(-11,-8,move)
         y=hero?-1:mix(-2,-11,move);z=-22;shift=0
      }
   }
   const az=a*rad,el=b*rad
   const target=watch.position.clone().add(new V(x,y,z).multiplyScalar(.001))
   target.addScaledVector(new V(Math.cos(az),0,-Math.sin(az)),shift*h*.001*width/height)
   const distance=.00295*h
   camera.position.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(distance).add(target)
   camera.up.set(0,1,0);camera.lookAt(target);camera.rotateZ(roll*rad)
   Object.assign(camera,{aspect:width/height,near:.001,far:2,fov:2*Math.atan(.5/2.95)/rad})
   camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
   setup(rig,d,center,changed,!clean);renderer.render(scene,camera)
   first=false;section=j
   ctx.drawImage(surface,0,0)
   ctx.save()
   ctx.scale(width/(vertical?720:1280),height/(vertical?1280:720))
   const edge=vertical?ctx.createRadialGradient(360,580,120,360,580,850):ctx.createRadialGradient(640,360,124,640,360,785)
   edge.addColorStop(0,'rgba(0,0,0,0)');edge.addColorStop(1,'rgba(1,7,8,.46)')
   ctx.fillStyle=edge;ctx.fillRect(0,0,1280,1280)
   if(j===3&&(!vertical||time>=4.5)){
      const alpha=ease((u-.30)*3.5)
      ctx.globalAlpha=alpha
      ctx.translate(vertical?360:373,(vertical?1085:352)+14*(1-alpha))
      ctx.textAlign='center';ctx.fillStyle='#f7eee0'
      ctx.font='400 51px Arial, sans-serif';ctx.letterSpacing='10px'
      ctx.fillText('MERIDIAN',0,0)
      ctx.fillStyle='#d4b38a';ctx.font='400 16px Arial, sans-serif';ctx.letterSpacing='5px'
      ctx.fillText('0 3',0,-69)
      ctx.fillRect(-90,-76,46,1);ctx.fillRect(44,-76,46,1)
      ctx.fillStyle='#c7cecb';ctx.font='400 14px Arial, sans-serif';ctx.letterSpacing='3.6px'
      ctx.fillText('AUTOMATIC CHRONOGRAPH',0,49)
   }
   ctx.restore()
   const fade=vertical?0:1-ease((12-t)*2.5)
   if(fade>0){ctx.fillStyle='rgba(3,8,9,'+fade+')';ctx.fillRect(0,0,width,height)}
   return canvas
 }
 async function render(progress,rate=24){
    const encoder=await film(canvas,width,height,rate)
    try{
      for(let i=0;i<(vertical?6:12)*rate;i++){
        frame(i/rate);await encoder.add(i);progress(i+1)
        if(i%3===0)await new Promise(r=>setTimeout(r,5))
      }
      return await encoder.finish()
    }finally{encoder.close()}
 }
 return {frame,render,dispose(){renderer.dispose();renderer.forceContextLoss()}}
}
