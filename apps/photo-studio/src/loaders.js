import * as T from 'threepipe'
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js'
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const decoders = new URL('decoders/', document.baseURI).href
let draco, ktx2
// A glTF loader with the decoders for Draco, meshopt and KTX2 (Basis) files. The decoders load when a file needs them.
export function gltfLoader(renderer, manager) {
    draco ??= new T.DRACOLoader2().setDecoderPath(decoders + 'draco/')
    ktx2 ??= new KTX2Loader().setTranscoderPath(decoders + 'basis/').detectSupport(renderer)
    return new T.GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
}
