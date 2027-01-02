import {
    AnimationObjectPlugin,
    AssetExporterPlugin,
    BaseGroundPlugin,
    CameraViewPlugin,
    CanvasSnapshotPlugin,
    CascadedShadowsPlugin,
    ChromaticAberrationPlugin,
    Class,
    ClearcoatTintPlugin,
    ContactShadowGroundPlugin,
    CustomBumpMapPlugin,
    DepthBufferPlugin,
    DeviceOrientationControlsPlugin,
    DropzonePlugin,
    DynamicImportPlugin,
    EditorViewWidgetPlugin, EntityComponentPlugin,
    FilmicGrainPlugin,
    LUTPlugin,
    GeometryGeneratorPlugin,
    HotspotUVPlugin,
    DecalsPlugin,
    FragmentClippingExtensionPlugin,
    ProjectedDecalsPlugin,
    FrameFadePlugin,
    FullScreenPlugin,
    GBufferPlugin,
    GLTFAnimationPlugin,
    GLTFKHRMaterialVariantsPlugin,
    GLTFMeshOptDecodePlugin,
    getUrlQueryParam,
    HalfFloatType,
    HemisphereLight,
    HDRiGroundPlugin,
    InteractionPromptPlugin,
    IViewerPlugin,
    KTX2LoadPlugin,
    KTXLoadPlugin,
    LoadingScreenPlugin,
    MeshOptSimplifyModifierPlugin,
    NoiseBumpMaterialPlugin,
    NormalBufferPlugin,
    Object3DGeneratorPlugin,
    Object3DWidgetsPlugin,
    ObjectConstraintsPlugin,
    ParallaxMappingPlugin,
    PathToolPlugin,
    PerfPanelPlugin,
    PickingPlugin,
    PLYLoadPlugin,
    PointerLockControlsPlugin,
    PopmotionPlugin,
    ProgressivePlugin,
    RenderTargetPreviewPlugin,
    Rhino3dmLoadPlugin,
    SSAAPlugin,
    SSAOPlugin,
    ScreenSpaceDecalsPlugin,
    STLLoadPlugin,
    TextureLoader2,
    ThreeFirstPersonControlsPlugin,
    ThreeViewer,
    TonemapPlugin,
    TransformAnimationPlugin,
    TransformControlsPlugin,
    PivotControlsPlugin,
    PivotEditPlugin,
    UndoManagerPlugin,
    UnsignedByteType,
    USDZLoadPlugin,
    ViewerUiConfigPlugin,
    VignettePlugin,
    VirtualCamerasPlugin,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {EditorCameraPlugin, EditorPageLayout, InspectorPlugin, LayersPanelPlugin, NotesPlugin, SelectionOutlinePlugin, StickyNotesUiPlugin, TweakpaneEditorPlugin} from '@threepipe/plugin-tweakpane-editor'
import {BlendLoadPlugin} from '@threepipe/plugin-blend-importer'
import {extraImportPlugins} from '@threepipe/plugins-extra-importers'
import {FontLibrary, GeometryGeneratorExtrasPlugin} from '@threepipe/plugin-geometry-generator'
import {GaussianSplattingPlugin} from '@threepipe/plugin-gaussian-splatting'
import {MaterialConfiguratorPlugin, SwitchNodePlugin} from '@threepipe/plugin-configurator'
import {AWSClientPlugin, TransfrSharePlugin} from '@threepipe/plugin-network'
import {GLTFDracoExportPlugin, GLTFSpecGlossinessConverterPlugin} from '@threepipe/plugin-gltf-transform'
import {
    B3DMLoadPlugin,
    CMPTLoadPlugin,
    DeepZoomImageLoadPlugin,
    EnvironmentControlsPlugin,
    GlobeControlsPlugin,
    I3DMLoadPlugin,
    PNTSLoadPlugin,
    TilesRendererPlugin,
} from '@threepipe/plugin-3d-tiles-renderer'
import {AssimpJsPlugin} from '@threepipe/plugin-assimpjs'
import {ThreeGpuPathTracerPlugin} from '@threepipe/plugin-path-tracing'
import {TimelineUiPlugin} from '@threepipe/plugin-timeline-ui'
import {
    AnisotropyPlugin,
    LayeredMaterialPlugin,
    ThinFilmLayerPlugin,
    TriplanarUVMappingPlugin,
    BloomPlugin,
    DepthOfFieldPlugin,
    OutlinePlugin,
    SSContactShadowsPlugin,
    SSGIPlugin,
    SSReflectionPlugin,
    TemporalAAPlugin,
    VelocityBufferPlugin,
} from '@threepipe/webgi-plugins'
import {TroikaTextPlugin} from '@threepipe/plugin-troika-text'
import {AnnotationsPlugin} from '@threepipe/plugin-annotations'

export class ThreeEditor extends ThreeViewer {

    editorPlugins: (IViewerPlugin | Class<IViewerPlugin>)[] = [
        UndoManagerPlugin,
        LoadingScreenPlugin,
        AssetExporterPlugin,
        GLTFDracoExportPlugin,
        GLTFSpecGlossinessConverterPlugin,
        PopmotionPlugin,
        AnimationObjectPlugin,
        EntityComponentPlugin,
        new ProgressivePlugin(),
        new SSAAPlugin(),
        GLTFAnimationPlugin,
        TransformAnimationPlugin,
        new GBufferPlugin(HalfFloatType, true, true, true),
        new DepthBufferPlugin(HalfFloatType, false, false),
        new NormalBufferPlugin(HalfFloatType, false),
        CameraViewPlugin,
        EditorCameraPlugin,
        FullScreenPlugin,
        PickingPlugin,
        ObjectConstraintsPlugin,
        new TransformControlsPlugin(false),
        new PivotControlsPlugin(false),
        new PivotEditPlugin(false),
        new OutlinePlugin(false), // off: the SelectionOutlinePlugin draws the selection; turn it on in the Interaction mode to compare
        SelectionOutlinePlugin,
        EditorViewWidgetPlugin,
        ViewerUiConfigPlugin,
        ClearcoatTintPlugin,
        FragmentClippingExtensionPlugin,
        ProjectedDecalsPlugin,
        NoiseBumpMaterialPlugin,
        CustomBumpMapPlugin,
        AnisotropyPlugin,
        TriplanarUVMappingPlugin,
        ThinFilmLayerPlugin,
        LayeredMaterialPlugin,
        new ParallaxMappingPlugin(false),
        GLTFKHRMaterialVariantsPlugin,
        VirtualCamerasPlugin,
        // new SceneUiConfigPlugin(), // this is already in ViewerUiPlugin
        new RenderTargetPreviewPlugin(true),
        PerfPanelPlugin,
        new FrameFadePlugin(),
        new HDRiGroundPlugin(false, true),
        new VignettePlugin(false),
        new ChromaticAberrationPlugin(false),
        new FilmicGrainPlugin(false),
        new LUTPlugin(false),
        new SSAOPlugin(UnsignedByteType, 1),
        ScreenSpaceDecalsPlugin,
        SSReflectionPlugin, new SSContactShadowsPlugin(false),
        new DepthOfFieldPlugin(false), BloomPlugin,
        TemporalAAPlugin, new VelocityBufferPlugin(UnsignedByteType, false),
        new SSGIPlugin(UnsignedByteType, 1, false),
        KTX2LoadPlugin, KTXLoadPlugin, PLYLoadPlugin, Rhino3dmLoadPlugin, STLLoadPlugin, USDZLoadPlugin,
        BlendLoadPlugin,
        // the layers, placed in the left sidebar of the page frame in init(), and the inspector of the selection
        LayersPanelPlugin, InspectorPlugin,
        new Object3DWidgetsPlugin(false),
        Object3DGeneratorPlugin,
        GeometryGeneratorPlugin,
        GeometryGeneratorExtrasPlugin,
        // draw and edit paths: Shift+P draws a new one, Enter (or a double-click) edits the points of the selected line
        PathToolPlugin, // after GeometryGeneratorPlugin, its dependency
        HotspotUVPlugin,
        DecalsPlugin,
        GaussianSplattingPlugin,
        // BaseGroundPlugin,
        ContactShadowGroundPlugin,
        CanvasSnapshotPlugin,
        DeviceOrientationControlsPlugin, PointerLockControlsPlugin, ThreeFirstPersonControlsPlugin,
        // InteractionPromptPlugin, // todo disable when not in Viewer tab, like in webgi
        new MeshOptSimplifyModifierPlugin(false, document.head), // will auto-initialize on first use.
        new GLTFMeshOptDecodePlugin(true, document.head),
        // new BasicSVGRendererPlugin(false, true),
        ...extraImportPlugins,
        MaterialConfiguratorPlugin, SwitchNodePlugin,
        AWSClientPlugin, TransfrSharePlugin,

        EnvironmentControlsPlugin, GlobeControlsPlugin,
        B3DMLoadPlugin, I3DMLoadPlugin, PNTSLoadPlugin, CMPTLoadPlugin,
        TilesRendererPlugin, DeepZoomImageLoadPlugin, /* SlippyMapTilesLoadPlugin,*/
        new AssimpJsPlugin(false),
        new ThreeGpuPathTracerPlugin(false),
        new TimelineUiPlugin(false, document.body),
        TroikaTextPlugin,
        new CascadedShadowsPlugin(false),
        DynamicImportPlugin,
        NotesPlugin, StickyNotesUiPlugin,
        // editable: Add annotation in its folder (Interaction), then click a surface; edits are undoable
        new AnnotationsPlugin({editable: true}),
    ]

    editorModes: Record<string, Class<IViewerPlugin<any>>[]> = {
        ['Viewer']: [ViewerUiConfigPlugin, EditorCameraPlugin, DropzonePlugin, BaseGroundPlugin, ContactShadowGroundPlugin, TweakpaneUiPlugin, TweakpaneEditorPlugin, InteractionPromptPlugin, ThreeGpuPathTracerPlugin, FullScreenPlugin],
        ['Interaction']: [LayersPanelPlugin, InspectorPlugin, TransformControlsPlugin, PivotControlsPlugin, PivotEditPlugin, PathToolPlugin, PickingPlugin, OutlinePlugin, SelectionOutlinePlugin, AnnotationsPlugin, Object3DGeneratorPlugin, GeometryGeneratorPlugin, HotspotUVPlugin, DecalsPlugin, EditorViewWidgetPlugin, ObjectConstraintsPlugin, Object3DWidgetsPlugin, MeshOptSimplifyModifierPlugin],
        ['Buffers']: [GBufferPlugin, DepthBufferPlugin, NormalBufferPlugin, CascadedShadowsPlugin],
        ['Post-processing']: [TonemapPlugin, ProgressivePlugin, SSAAPlugin, SSAOPlugin, ScreenSpaceDecalsPlugin, SSReflectionPlugin, BloomPlugin, DepthOfFieldPlugin, SSGIPlugin, FrameFadePlugin, VignettePlugin, ChromaticAberrationPlugin, FilmicGrainPlugin, LUTPlugin, TemporalAAPlugin, VelocityBufferPlugin, SSContactShadowsPlugin],
        ['Export']: [AssetExporterPlugin, CanvasSnapshotPlugin, AWSClientPlugin, TransfrSharePlugin, AssimpJsPlugin, LoadingScreenPlugin],
        ['Configurator']: [MaterialConfiguratorPlugin, SwitchNodePlugin, GLTFKHRMaterialVariantsPlugin],
        ['Animation']: [TimelineUiPlugin, AnimationObjectPlugin, GLTFAnimationPlugin, CameraViewPlugin],
        ['Extras']: [HDRiGroundPlugin, Rhino3dmLoadPlugin, ClearcoatTintPlugin, FragmentClippingExtensionPlugin, ProjectedDecalsPlugin, NoiseBumpMaterialPlugin, AnisotropyPlugin, TriplanarUVMappingPlugin, ThinFilmLayerPlugin, LayeredMaterialPlugin, CustomBumpMapPlugin, VirtualCamerasPlugin, TilesRendererPlugin, EntityComponentPlugin, StickyNotesUiPlugin, NotesPlugin],
        ['Debug']: [RenderTargetPreviewPlugin, PerfPanelPlugin, DynamicImportPlugin],
    }

    async init() {
        await this.addPlugins(this.editorPlugins)

        KTX2LoadPlugin.SAVE_SOURCE_BLOBS = true // so that ktx files can be exported.
        TextureLoader2.SAVE_SOURCE_BLOBS = true // so raster images (jpeg/png) export without canvas re-encode.

        // to show more details in the UI and allow to edit changes in title etc.
        const mat = this.getPlugin(MaterialConfiguratorPlugin)
        mat && (mat.enableEditContextMenus = true)
        const swi = this.getPlugin(SwitchNodePlugin)
        swi && (swi.enableEditContextMenus = true)

        const loading = this.getPlugin(LoadingScreenPlugin)
        loading && (loading.isEditor = true)

        // disable fading on update
        const fade = this.getPlugin(FrameFadePlugin)
        fade && (fade.isEditor = true)

        // the buttons of the notes go above the perf pill at the bottom left of the canvas
        const sticky = this.getPlugin(StickyNotesUiPlugin)
        sticky && (sticky.dock.style.bottom = '56px')

        const taa = this.getPlugin(TemporalAAPlugin)
        taa && (taa.stableNoise = true)

        const rt = this.getPlugin(RenderTargetPreviewPlugin)
        if (rt && this.debug) {
            const gbuffer = this.getPlugin(GBufferPlugin)
            if (gbuffer) {
                rt.addTarget(gbuffer.target, 'normalDepth')
                rt.addTarget(gbuffer.target, 'gBufferFlags', false, false, true, undefined, 1)
            }
            const depth = this.getPlugin(DepthBufferPlugin)
            const normal = this.getPlugin(NormalBufferPlugin)
            depth && rt.addTarget(this.getPlugin(DepthBufferPlugin)?.target, 'depth', false, false, false)
            normal && rt.addTarget(this.getPlugin(NormalBufferPlugin)?.target, 'normal', false, true, false)
        }

        this.addPluginSync(new TweakpaneUiPlugin())
        const editor = this.addPluginSync(new TweakpaneEditorPlugin())

        editor.loadPlugins(this.editorModes)

        // the layers and the inspector of the selection are panels of the page frame, each with an entry in the mode bar;
        // the person moves a panel with the menu of its entry. A panel is out of the frame while its plugin is off.
        // The layers: in the left sidebar (?layers=bottom: in the bottom strip). The inspector: ?inspector=swap (the
        // default), in the right sidebar, and while something is selected it takes the whole panel (the settings of the
        // mode hide; a click on a mode shows them); ?inspector=right, in the right sidebar above the mode settings;
        // ?inspector=left, under the layers.
        const layers = this.getPlugin(LayersPanelPlugin)
        const inspector = this.getPlugin(InspectorPlugin)
        const inspectorParam = getUrlQueryParam('inspector')
        const inspectorPlace = inspectorParam === 'right' || inspectorParam === 'left' ? inspectorParam : 'swap'
        // swap: only while the inspector is in the right sidebar (the person can move it elsewhere)
        const swap = () => {
            const frame = editor.frame
            if (inspectorPlace !== 'swap' || !frame || frame.panelArea('inspector') !== 'right') return
            const selected = !!inspector?.hasSelection
            frame.setPanelHidden('inspector', !selected)
            frame.setModeSettingsHidden(selected)
        }
        if (layers) {
            const area = getUrlQueryParam('layers') === 'bottom' ? 'bottom' : 'left'
            const placeLayers = () => layers.isDisabled() ? editor.removePanel('layers') :
                editor.addPanel('layers', layers.element, {...LayersPanelPlugin.AreaEntry, area})
            placeLayers()
            layers.addEventListener('enabledChange', placeLayers)
        }
        if (inspector) {
            const area = inspectorPlace === 'left' ? 'left' : 'right'
            const placeInspector = () => {
                if (inspector.isDisabled()) editor.removePanel('inspector')
                else editor.addPanel('inspector', inspector.element, {...InspectorPlugin.AreaEntry, area})
                swap()
            }
            placeInspector()
            inspector.addEventListener('enabledChange', placeInspector)
            inspector.addEventListener('selectionChange', swap)
        }
        // a new frame (a change of the layout, like classic and back) starts with the mode settings shown
        editor.addEventListener('frameChange', swap)

        // the name in the page frame: the first loaded model or viewer config file (not a texture or an environment
        // map) names the document, and a click on the name renames it; the files dropped after it do not change it. The
        // exported file takes the name, also after a viewer config sets the exporter (its own exportOptions, or Reset
        // All Settings); a name typed in the exporter's field stays until then. A project system could set
        // editor.documentName instead.
        const exporter = this.getPlugin(AssetExporterPlugin)
        // the extension of the file that named the document: the exporter adds its own, and a dot in a typed name stays
        let fileExt = ''
        const exportName = () => {
            const name = editor.documentName
            const ext = fileExt && name.toLowerCase().endsWith(fileExt) ? fileExt : ''
            if (!exporter) return
            exporter.exportOptions.name = name.slice(0, name.length - ext.length)
            exporter.uiConfig?.uiRefresh?.(true) // its name field
        }
        editor.addEventListener('documentNameChange', exportName)
        exporter?.addEventListener('deserialize', exportName)
        editor.documentName = 'Untitled'
        this.assetManager.addEventListener('loadAsset', ({data}) => {
            const name = editor.documentName === 'Untitled' ? loadedFileName(data) : '' // not named by a file before, or by the person
            if (name) {
                fileExt = name.match(/\.[^.]+$/)?.[0].toLowerCase() ?? ''
                editor.documentName = name
            }
        })

        await FontLibrary.Init // required for text geometry generation. todo add to other editors?

    }
}

/** The file name of a loaded model or viewer config: a dropped or picked file has it on its blob, a URL load in its path */
function loadedFileName(data: any): string {
    if (data?.assetType !== 'model' && data?.assetType !== 'config') return ''
    const blob = data.__rootBlob
    if (blob) return blob.filePath?.split('/').pop() || blob.name || ''
    const path: string | undefined = data.userData?.rootPath || data.__rootPath
    if (!path || path.startsWith('blob:') || path.startsWith('data:')) return ''
    const base = path.split(/[?#]/)[0].split('/').pop() || ''
    try {
        return decodeURIComponent(base)
    } catch (e) {
        return base
    }
}

export interface StartThreeEditorOptions {
    canvas: HTMLCanvasElement
    /** The model to load, else the page's `?m=` or `?model=` (with `?ext=` or `?model-extension=`) */
    model?: string
    /** Runs after the editor is made and before init(): add plugins (to {@link ThreeEditor.editorPlugins}) and modes */
    beforeInit?: (viewer: ThreeEditor) => void
}

/**
 * The editor of the tweakpane-editor example, set up from the page's query: the viewer's options, the plugins and the
 * modes ({@link ThreeEditor}), the page layout, a light, the environment map and the model. Other examples start the
 * same editor with it (agent-socket-plugin).
 */
export async function startThreeEditor({canvas, model, beforeInit}: StartThreeEditorOptions): Promise<ThreeEditor> {

    const viewer = new ThreeEditor({
        canvas,
        renderScale: 'auto',
        msaa: checkQuery('msaa', true),
        rgbm: checkQuery('rgbm', true),
        debug: checkQuery('debug', false),
        assetManager: {
            storage: checkQuery('cache', true),
        },
        // set it to true if you only have opaque objects in the scene to get better performance.
        zPrepass: checkQuery('depthPrepass', checkQuery('zPrepass', false)),
        modelRootScale: parseFloat(getUrlQueryParam('modelRootScale', '1')!),
        dropzone: {
            autoImport: true,
            autoAdd: true,
            addOptions: {
                autoScale: checkQuery('autoScale', true),
                autoCenter: checkQuery('autoCenter', true),
                autoScaleRadius: parseFloat(getUrlQueryParam('autoScaleRadius', '2')!),
                clearSceneObjects: checkQuery('clearSceneObjectsOnDrop', false), // clear the scene before adding new objects on drop.
                license: getUrlQueryParam('licenseText') ?? undefined, // Any license to set on imported objects
            },
        },
    })
    beforeInit?.(viewer)
    await viewer.init()

    // ?layout=titlebar | statusbar | floating | classic: the page layout (TweakpaneEditorPlugin.layout), for this visit
    // only (a layout set from code is not kept). Without it, the layout picked last in the layout menu or the UI, else
    // the title bar.
    const layout = getUrlQueryParam('layout') as EditorPageLayout | null
    const editor = viewer.getPlugin(TweakpaneEditorPlugin)
    if (layout && editor) editor.layout = layout

    // for fat lines
    // GLTFLoader2.UseMeshLines = true
    // LineGeometryGenerator.UseMeshLines = true

    const hemiLight = viewer.scene.addObject(new HemisphereLight(0xffffff, 0x444444, 5), {addToRoot: true})
    hemiLight.name = 'Hemisphere Light'

    await viewer.setEnvironmentMap(getUrlQueryParam('env') ?? 'https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const transfr = viewer.getPlugin(TransfrSharePlugin)
    transfr && (transfr.queryParam = 'm')

    model = model || getUrlQueryParam('m') || getUrlQueryParam('model') || undefined
    if (model) {
        const ext = getUrlQueryParam('ext') || getUrlQueryParam('model-extension') || undefined
        const loader = viewer.getPlugin(DropzonePlugin) ?? viewer
        const obj = await loader.load(model, {fileExtension: ext})
        console.log(obj)
    }

    return viewer
}

function checkQuery(key: string, def = true) {
    return !['false', 'no', 'f', '0'].includes(getUrlQueryParam(key, def ? 'yes' : 'no')!.toLowerCase())
}
