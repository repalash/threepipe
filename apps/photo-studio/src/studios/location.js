// Stands, a tripod and cases, for a set outside: from the set kit of Light Studio (README.md, Walk-in studios)
export function locationKit({group,rod,cyl,box}){
 const face=(m,x,y,z,r,d,n=40)=>rod(m,[x,y,z],[x,y,z+d],r,r,n)
 function wheel(x,z){
  cyl('chrome',x,.07,z,.013,.07)
  for(let i of [-1,1])box('chrome',x+i*.021,.069,z+.012,.007,.054,.044,.003)
  rod('black',[x-.018,.047,z+.028],[x+.018,.047,z+.028],.047)
  rod('chrome',[x-.028,.047,z+.028],[x+.028,.047,z+.028],.019)
 }
 function stand(x,z,h){
  cyl('chrome',x,.155,z,.027,h-.155,.017)
  for(let j of [.235,.368,.74*h,h-.1]){
   cyl('black',x,j,z,.036,.042)
   rod('chrome',[x,j+.02,z],[x+.063,j+.02,z],.008)
   cyl('chrome',x+.063,j,z,.009,.048)
  }
  for(let i=0;i<3;i++){
   const a=2.0944*i+.194,X=x+.436*Math.sin(a),Z=z+.436*Math.cos(a)
   rod('chrome',[x,.413,z],[X,.127,Z],.014)
   rod('chrome',[x,.19,z],[X*.66+x*.34,.225,Z*.66+z*.34],.008)
   wheel(X,Z)
  }
 }
 function camera(x,y,z){
  box('black',x,y,z,.247,.152,.106,.021)
  for(let j of [-1,1])box('chrome',x,y+j*.064,z,.247,.025,.109,.008)
  box('black',x,y+.094,z,.082,.054,.079,.014)
  for(let i=0;i<6;i++)face(i%2?'black':'chrome',x,y,z+.056+i*.028,.072-.003*i,.028)
  face('lens',x,y,z+.225,.049,.008)
  box('face',x-.017,y,z-.055,.149,.089,.004)
  cyl('chrome',x+.089,y+.076,z,.021,.022)
 }
 function capture(x,z,ry){const tripod=group('Capture',x,0,z);tripod.rotation.y=ry
 for(let j=0;j<3;j++){
  let x=.575*Math.cos(j*2.094),z=.575*Math.sin(j*2.094)
  rod('chrome',[x,.031,z],[x*.065,1.176,z*.065],.015,.026)
  rod('black',[x*.473,.678,z*.473],[x*.078,1.158,z*.078],.029)
  cyl('black',x,0,z,.034,.064)
 }
 cyl('black',0,1.114,0,.071,.213);rod('steel',[0,1.24,0],[.21,1.171,-.394],.016)
 camera(0,1.396,0)
 return tripod
 }
 function crate(x,y,z,w,h,angle){
  const g=group('Road case',x,y,z);g.rotation.y=angle
  const d=.62*w
  box('case',0,h/2,0,w,h,d,.016)
  for(let s of [-1,1]){
   for(let a of [-1,1]){
    box('chrome',w*s*.5,h/2,d*a*.5,.026,h,.026,.005)
    for(let b of [.019,h-.019])box('chrome',w*s*.5,b,d*a*.5,.071,.058,.071,.011)
   }
   for(let v of [.017,h-.127,h-.013]){
    box('chrome',w*s/2,v,0,.022,.018,d)
    box('chrome',0,v,d*s/2,w,.018,.022)
   }
   box('chrome',s*w*.319,h-.125,d*.5,.065,.102,.016)
   box('black',s*w*.319,h-.125,d*.5+.011,.03,.057,.008)
  }
  box('chrome',0,h*.37,d*.5,.209,.106,.016)
  box('black',0,h*.37,d*.5+.01,.174,.081,.013)
  box('chrome',0,h*.37,d*.5+.02,.158,.018,.007)
  box('tape',w*.31,h*.29,d*.5+.002,.109,.051,.005).rotation.z=.08
 }

 return {stand,camera,capture,crate}
}
