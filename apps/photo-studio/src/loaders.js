import * as T from 'threepipe'
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js'
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const decoders=new URL('decoders/',document.baseURI).href
let draco,ktx2
// A glTF loader with the decoders for Draco, meshopt and KTX2 (Basis) files. The decoders load when a file needs them.
export function gltfLoader(renderer,manager){
 draco??=new T.DRACOLoader2().setDecoderPath(decoders+'draco/')
 ktx2??=new KTX2Loader().setTranscoderPath(decoders+'basis/').detectSupport(renderer)
 return new T.GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
}

// A picked file's path in its folder: what a drive item or a chosen folder gives, else its name
export const pathOf=f=>f.studioPath||f.webkitRelativePath||f.name
export function withPath(blob,path){
 const file=new File([blob],path.split('/').pop(),{type:blob.type})
 Object.defineProperty(file,'studioPath',{value:path})
 return file
}
export const mainFile=files=>files.find(f=>/\.gl(b|tf)$/i.test(f.name))
// The file a glTF asks for: by its path next to the glTF, else by its name when only one has it (files picked one by
// one have no folders). Two files of one name are never swapped for each other.
export function resourceOf(files,uri,main){
 const parts=pathOf(main).split('/').slice(0,-1)
 for(const part of decodeURIComponent(uri.replace(/[?#].*$/,'')).split('/')){
    if(part==='..')parts.pop()
    else if(part&&part!=='.')parts.push(part)
 }
 const path=parts.join('/'),exact=files.find(f=>pathOf(f)===path)
 if(exact)return exact
 const named=files.filter(f=>f.name===parts.at(-1))
 if(named.length>1)throw Error('Two files are named '+parts.at(-1)+'. Choose the whole folder, or a GLB.')
 if(!named.length)throw Error('Missing file: '+path)
 return named[0]
}
