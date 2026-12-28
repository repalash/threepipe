import {AViewerPluginSync, EntityComponentPlugin, type IObject3D, type ThreeViewer} from 'threepipe'
import {EyePlugin, HairPlugin, SkinPlugin} from '@threepipe/plugin-human'
import {CharacterComponent} from './CharacterComponent'
import type {CharacterInfo} from './CharacterRig'
import {characterGLTFExtension, endRest} from './characterGLTFExtension'

/**
 * Character Plugin
 *
 * People in a scene: loads and saves them in a GLB, with skin, eyes, hair and expressions, and moves their face and eyes.
 * It brings the plugins that draw them.
 *
 * ```typescript
 * viewer.addPluginSync(CharacterPlugin)
 * const anna = CharacterPlugin.Get(await viewer.load('anna.glb'))
 * anna.setExpression({smile: 0.6})
 * anna.lookAt(viewer.scene.mainCamera)
 * ```
 * @category Plugins
 */
export class CharacterPlugin extends AViewerPluginSync {
    static readonly PluginType = 'CharacterPlugin'
    enabled = true
    dependencies = [EntityComponentPlugin, SkinPlugin, HairPlugin, EyePlugin]
    toJSON: any = undefined

    /** The character of an object: on it, in it, or that it is a part of */
    static Get(object?: IObject3D | null): CharacterComponent | undefined {
        if (!object) return undefined
        let found: CharacterComponent | undefined
        object.traverse(o => { found ??= EntityComponentPlugin.GetComponent(o, CharacterComponent) as CharacterComponent | undefined })
        return found ?? EntityComponentPlugin.GetComponentInParent(object, CharacterComponent) as CharacterComponent ?? undefined
    }

    /** Makes a character of an object, which can be any model: says which nodes are its eyes and its head, and what its expressions move */
    make(object: IObject3D, info: CharacterInfo): CharacterComponent {
        object.userData.character = info
        const has = EntityComponentPlugin.GetComponent(object, CharacterComponent) as CharacterComponent | undefined
        if (has) {
            has.refresh()
            return has
        }
        return this._viewer!.getPlugin(EntityComponentPlugin)!.addComponent(object, CharacterComponent).component as CharacterComponent
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.registerGltfExtension(characterGLTFExtension)
        viewer.getPlugin(EntityComponentPlugin)!.addComponentType(CharacterComponent)
        viewer.object3dManager.addEventListener('objectAdd', this._added)
        viewer.assetManager.exporter?.addEventListener('exportFile', this._exported)
        for (const object of viewer.object3dManager.getObjects()) this._added({object})
    }

    onRemove(viewer: ThreeViewer) {
        viewer.object3dManager.removeEventListener('objectAdd', this._added)
        viewer.assetManager.exporter?.removeEventListener('exportFile', this._exported)
        viewer.getPlugin(EntityComponentPlugin)?.removeComponentType(CharacterComponent)
        viewer.assetManager.unregisterGltfExtension(characterGLTFExtension.name)
        super.onRemove(viewer)
    }

    private _exported = ({state}: {state: string}) => { if (state === 'error') endRest() }

    private _added = ({object}: {object?: IObject3D}) => {
        const info = object?.userData.character as CharacterInfo | undefined
        if (info && !EntityComponentPlugin.GetComponent(object!, CharacterComponent)) this.make(object!, info)
    }
}
