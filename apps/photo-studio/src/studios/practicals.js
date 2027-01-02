// The lamps on the grid of the two stages: from the set kit of Light Studio (README.md, Walk-in studios)
export function lights({box,rod,wire,zone,config}){
 zone('Practicals')
 for(const [x,z,w,d,y] of [[4.5,3.25,3,2,3.59],[1.54,4.54,.16,2.4,3.96],[7.46,4.54,.16,2.4,3.96]]){
  const h=w>1?.22:.091
  box('body',x,y+h/2,z,w,h,d,.012)
  box('panel',x,y-.005,z,w-.036,.01,d-.036,.005)
  for(const s of [-1,1]){
   box('coat',x+s*(w/2-.009),y+h*.5,z,.026,h+.02,d)
   box('coat',x,y+h*.5,z+s*(d/2-.01),w,h+.02,.026)
   const b=z+s*(d/2-.16),r=.53+1.54*Math.round((b-.53)/1.54)
   for(const dx of w>1?[-1.31,1.31]:[0]){
    box('metal',x+dx,4.29,r,.055,.15,.116)
    rod('trim',[x+dx,y+h,b],[x+dx,4.25,r],.007)
    box('metal',x+dx,y+h,b,.054,.037,.077)
   }
  }
  wire('coat',[[x,y+h,z],[x+.14,y+.07,z+.49],[x+.12,4.22,z+.41],[x+.12,4.31,3.61]],.01)
 }
 if(config.black)for(const x of [2.55,6.45]){
  box('body',x,.028,1.77,.43,.046,.48,.018)
  rod('metal',[x,.05,1.77],[x,1.42,1.77],.024)
  box('coat',x,1.24,1.84,.118,1.92,.127,.018)
  box(x<4?'cool':'warm',x,1.24,1.91,.076,1.85,.016,.008)
 }
}
