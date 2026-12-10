import {FileLoader} from 'three'
import {unzipSync} from 'three/examples/jsm/libs/fflate.module.js'

export class ZipLoader extends FileLoader {

    load(url: string, onLoad?: (t: any) => void, onProgress?: (event: ProgressEvent) => void, onError?: (event: ErrorEvent) => void): void {
        this.setResponseType('arraybuffer')
        return super.load(url, (buffer: any)=>{
            // const files = blob.arrayBuffer().then(buff => )
            let files: ReturnType<typeof unzipSync>
            try {
                files = unzipSync(new Uint8Array(buffer))
            } catch (e: any) {
                // thrown in the callback of FileLoader it would be uncaught, and loadAsync would never settle
                if (onError) onError(e)
                else console.error('ZipLoader: unable to unzip', url, e)
                this.manager.itemError(url)
                return
            }
            const map = new Map<string, File>(Object.entries(files).map(([path, fileBuffer]) => {
                return [path, new File([fileBuffer as any], path)]
            }))
            onLoad?.(map)
        }, onProgress, onError)
    }

}
