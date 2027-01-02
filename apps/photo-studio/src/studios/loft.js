// The Daylight Loft: what it adds to the room of the kit, and its materials
export const loft={
 files:'https://files.threepipe.org/a/31391826294e1e85/',tint:[1,.69,.409],
 palette:{stone:0xe3dbcf,oak:0x98775e,linen:0xfff2dc},
 buildSet({T,box,zone,add,rod,wire,rand}){
  zone('Lounge')
  // Russet and olive bolsters with sewn welts. Slightly uneven panels.
  for(const side of [-1,1]){
   const z=side<0?9.72:10.43,y=side<0?.675:.716
   const g=new T.SphereGeometry(1,42,24),a=g.attributes.position
   function puff(x,y,z){
    const p=t=>Math.sign(t)*Math.abs(t)**.53
    return [.118*p(x)*(1-.08*Math.cos(z*12)*Math.pow(y,4)),.197*p(y),.209*p(z)]
   }
   for(let i=0;i<a.count;i++)a.setXYZ(i,...puff(a.getX(i),a.getY(i),a.getZ(i)))
   g.computeVertexNormals();g.rotateX(.22*side);g.rotateZ(.29);add(g,side<0?'olive':'clay',.995,y,z)
   const path=[]
   for(let i=0;i<=40;i++){
    const t=i*Math.PI/20,v=new T.Vector3(...puff(0,Math.cos(t),Math.sin(t))).applyEuler(new T.Euler(.22*side,0,.29,'ZXY'))
    path.push([.995+v.x,y+v.y,z+v.z])
   }
   wire('piping',path,.003,72)
  }
  // Pressed coffee pot and folded proofs.
  rod('pottery',[2.50,.374,10.438],[2.50,.489,10.438],.039,.047,36)
  rod('coat',[2.50,.487,10.438],[2.50,.49,10.438],.041)
  add(new T.TorusGeometry(.032,.007,9,22), 'pottery',2.546,.445,10.438)
  for(let i=0;i<4;i++)box('ivory',2.39,.372+i*.0015,9.482,.198,.001,.242,0,.1*i)
  zone('Furniture')
  for(const z of [6.65,7.803]){
   box('bronze',8.238,.765,z,.005,.037,.134,.002)
   box('ivory',8.234,.765,z,.004,.024,.103)
   for(const s of [-1,1]){
    rod('zinc',[8.222,.764,z+s*.058],[8.238,.764,z+s*.058],.004)
    for(const y of [.201,.526,.759])rod('iron',[8.278,y,7.225+s*1.095],[8.303,y,7.225+s*1.095],.011)
   }
  }
  for(let j=0;j<51;j++)box('coat',8.218,.857,6.04+j*.047,.002,j%5?.006:.013,.0015)
  for(let i=0;i<6;i++){
   const z=6.07+i*.072,h=.144+rand()*.12
   box(['olive','clay','coat','twill','bark','body'][i],8.668,.91+h/2,z,.174,h,.06,.004)
   for(const y of [.932,.943,.91+h-.034])box('bronze',8.58,y,z,.003,.003,.051)
  }
  // Flaked limewash on staggered courses. Small changes in face depth catch light.
  for(let j=0;j<39;j++)for(let i=0;i<19;i++){
   const z=4.31+i*.243+(j%2)*.121,y=.044+j*.081
   if(rand()<.42||z>8.77)continue
   box('brick',8.999-rand()*.004,y,z,.008,.074,.235,.0025)
  }
 },
 fragment:s=>s.replace('.39*wash','.21*wash').replace('C*=.69+.31*smoothstep','C*=.72+.28*smoothstep')
 .replace('gl_FragColor=vec4(max(color,vec3(.001)),1.);',`
 #ifdef OAK
 float oakY=dot(color,vec3(.27,.62,.11));
 color=mix(color,vec3(oakY),.39)*vec3(.91,.88,.92);
 #elif defined(BRICK)
 color=mix(color,vec3(dot(color,vec3(.32,.55,.13))),.12)*1.086;
 #elif defined(TWILL)||defined(OLIVE)||defined(CLAY)
 color*=.88+.24*grain;
 #endif
 gl_FragColor=vec4(max(color,vec3(.001)),1.);`)
 .replace('n=bump(n,.011*b.g',`float loss=smoothstep(.51,.63,texture2D(cement,coord*1.46).r+.21*(texture2D(cement,coord*14.).g-.5));
 C*=mix(vec3(1.),vec3(.62,.39,.27),loss*.57);
 n=bump(n,.013*b.g`)
 .replace('vec3(1.37,2.26,3.72)','vec3(1.43,2.17,3.32)').replace('vec3(.17,.09,.06)','vec3(.085,.054,.046)')
 .replace('lit*=.57;', 'lit*=.48;C*=vec3(.87,.95,1.08);')
 .replace('color*=.57+.43','color*=vec3(1.28,1.15,.94)*(.64+.36').replace('smoothstep(.13,.84,P.y);','smoothstep(.13,.84,P.y));')
 .replace('color+=vec3(1.,.77,.48)*lit','color+=vec3(1.,.79,.53)*(.18+.44*lit)')
 .replace('gl_FragColor=vec4(color,opacity);',`float light=smoothstep(.8,1.14,P.y)*(1.-smoothstep(3.82,4.36,P.y));
 color+=vec3(1.,.79,.57)*light*(.24+.46*lit)*(.88-.56*k);
 gl_FragColor=vec4(color,opacity);`)
}
