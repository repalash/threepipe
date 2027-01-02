import {defineConfig} from 'vitepress'
import llmstxt from 'vitepress-plugin-llms'

function absoluteLinks<T>(items: T): T {
  if (Array.isArray(items)) return items.map(absoluteLinks) as T
  if (!items || typeof items !== 'object') return items
  const item = {...items} as {link?: string, items?: unknown}
  if (item.link && !/^(\/|https?:)/.test(item.link)) item.link = '/' + item.link
  if (item.items) item.items = absoluteLinks(item.items)
  return item as T
}

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "threepipe",
  // the system's setting on a first visit; the choice (the navbar switch, or the examples gallery's) is kept in
  // localStorage 'vitepress-theme-appearance', which the gallery reads and writes too
  appearance: true,
  description: "The open cloud for 3D: an asset catalog, a drive, a photo studio for 3D models, and a framework on three.js",
  sitemap: {
    hostname: 'https://threepipe.org',
  },
  vite: {
    // llms.txt, llms-full.txt and a Markdown copy of each page, for agents
    plugins: [llmstxt({
      domain: 'https://threepipe.org',
      // the sidebar's links have no leading slash, which the plugin needs to match them to the pages
      sidebar: (sidebar) => absoluteLinks(sidebar),
      customLLMsTxtTemplate: `# threepipe

> A 3D web framework built on three.js: load a model, add plugins, render. Rendering, materials, post-processing,
> importers and exporters, UI and editors come as plugins.

## Use threepipe

- \`npm install threepipe\`, or start a project with \`npm create threepipe@latest\`.
- Import three.js classes from \`threepipe\`: it bundles its own three.js (the fork \`three-modded\`). With an import map,
  map \`three\` to threepipe too.
- Use threepipe's viewer, plugins and classes (\`ThreeViewer\`, \`PhysicalMaterial\`, the plugins below) instead of
  writing the same feature again in plain three.js.

## For agents

- All of these docs in one file: https://threepipe.org/llms-full.txt
- The examples and how to get their source: https://threepipe.org/examples/llms.txt
- API reference: https://threepipe.org/docs/
- In the npm package, an Agent Skill: \`node_modules/threepipe/skills/threepipe/SKILL.md\`

{toc}
`,
    })],
  },
  // the threepipe logo's icons (website/public, made by npm run brand:icons), under the site's base: `head` links are
  // not rebased, and a preview built with --base had none
  transformHead({siteConfig}) {
    const base = siteConfig.site.base
    return [
      ['link', {rel: 'icon', href: base + 'favicon.svg', type: 'image/svg+xml'}],
      ['link', {rel: 'icon', href: base + 'favicon.ico', sizes: '48x48'}],
      ['link', {rel: 'icon', href: base + 'favicon-32x32.png', sizes: '32x32', type: 'image/png'}],
      ['link', {rel: 'icon', href: base + 'favicon-16x16.png', sizes: '16x16', type: 'image/png'}],
      ['link', {rel: 'apple-touch-icon', href: base + 'apple-touch-icon.png'}],
      ['link', {rel: 'manifest', href: base + 'site.webmanifest'}],
    ]
  },
  themeConfig: {
    logo: '/logo.svg',
    outline: {level: 'deep', label: 'Outline'},

    // https://vitepress.dev/reference/default-theme-config
    nav: [
      { text: 'Docs', link: '/guide/getting-started', activeMatch: '^/(guide|plugin|package|notes)/' },
      // the examples and the API reference are built beside the site (scripts/build-site.sh): same origin, not the SPA
      { text: 'Examples', link: '/examples/', target: '_self' },
      { text: 'API', link: '/docs/', target: '_self' },
      { text: 'Catalog', link: 'https://cloud.threepipe.org/catalog' },
      { text: 'Cloud', link: 'https://cloud.threepipe.org/drive' },
      { text: 'Editor', link: '/examples/tweakpane-editor/', target: '_self' },
      { text: 'Light Studio', link: 'https://studio.threepipe.org' }
    ],

    sidebar: [
      {
        text: 'Introduction', collapsed: false,
        items: [
          {text: 'What is threepipe?', link: 'guide/introduction'},
          {text: 'Getting Started', link: 'guide/getting-started'},
          {text: 'threepipe Editors', link: 'guide/editors'},
          {text: 'Features', link: 'guide/features'},
          {text: 'Viewer API', link: 'guide/viewer-api'},
          {text: 'Core Plugins', link: 'guide/core-plugins'},
          {text: '@threepipe Packages', link: 'guide/threepipe-packages'},
          {text: 'FAQ', link: 'guide/faq'},
        ]
      },
      {
        text: 'Manual', collapsed: false,
        items: [
          {text: '3D Assets', link: 'guide/3d-assets'},
          {text: 'Loading Files', link: 'guide/loading-files'},
          {text: 'Sample Asset Catalog', link: 'guide/asset-catalog'},
          {text: 'Shape Grammars', link: 'guide/grammars'},
          {text: 'Materials', link: 'guide/materials'},
          {text: 'Exporting Files', link: 'guide/exporting-files'},
          {text: 'Render Pipeline', link: 'guide/render-pipeline'},
          {text: 'UI Configuration', link: 'guide/ui-config'},
          {text: 'Serialization', link: 'guide/serialization'},
          {text: 'Plugin System', link: 'guide/plugin-system'},
          {text: 'Physics', link: 'guide/physics'},
          {text: 'Material Extension', link: 'guide/material-extension'},
          {text: 'Screen Pass Shaders', link: 'guide/screen-pass'},
        ]
      },
      {
        text: 'Articles', collapsed: false,
        items: [
          {text: 'Mesh Lines (Spiral)', link: 'notes/fat-lines'},
          {text: 'glTF Mesh Lines', link: 'notes/gltf-mesh-lines'},
          {text: 'Setting Background', link: 'notes/scene-background'},
          {text: 'ShaderToy Shader Tutorial', link: 'notes/shadertoy-player'},
          {text: 'Using Vanilla Three.js code', link: 'notes/vanilla-threejs'},
          {text: 'Three.js properties in glTF', link: 'notes/gltf-three-extras-ext'},
          {text: 'Follow Path Constraint Animation', link: 'notes/follow-path-constraint'},
          {text: 'Material Extension Plugin', link: 'notes/material-extension-plugin'},
          {text: 'Dynamically Loaded Files', link: 'notes/dynamically-loaded-files'},
          {text: 'Widget Handle Picking', link: 'notes/widget-handle-picking'},
          {text: 'Widgets, Helpers & Gizmos', link: 'notes/widgets-and-helpers'},
          {text: 'Material Previews', link: 'notes/material-previews'},
          {text: 'Frame Updates: last, debounce, throttle', link: 'notes/frame-updates'},
          {text: 'Shadows: Shadow Side and Bias', link: 'notes/shadows'},
          {text: 'Legacy Bump Scale', link: 'notes/legacy-bump-scale'},
          {text: 'Miniature Worlds with a Coding Agent', link: 'notes/miniature-worlds'},
        ]
      },
      {
        text: 'Core Plugins', collapsed: false,
        items: [
          {
            text: 'Import', collapsed: true,
            items: [
              {text: 'Rhino3dmLoadPlugin', link: 'plugin/Rhino3dmLoadPlugin'},
              {text: 'PLYLoadPlugin', link: 'plugin/PLYLoadPlugin'},
              {text: 'STLLoadPlugin', link: 'plugin/STLLoadPlugin'},
              {text: 'KTX2LoadPlugin', link: 'plugin/KTX2LoadPlugin'},
              {text: 'KTXLoadPlugin', link: 'plugin/KTXLoadPlugin'},
              {text: 'USDZLoadPlugin', link: 'plugin/USDZLoadPlugin'},
              {text: 'GLTFMeshOptDecodePlugin', link: 'plugin/GLTFMeshOptDecodePlugin'},
              {text: 'LUTCubeLoader2', link: 'plugin/LUTCubeLoader2'},
              {text: 'TextureLoader2', link: 'plugin/TextureLoader2'},
            ],
          },
          {
            text: 'Basic Post-processing', collapsed: true,
            items: [
              {text: 'TonemapPlugin', link: 'plugin/TonemapPlugin'},
              {text: 'VignettePlugin', link: 'plugin/VignettePlugin'},
              {text: 'ChromaticAberrationPlugin', link: 'plugin/ChromaticAberrationPlugin'},
              {text: 'FilmicGrainPlugin', link: 'plugin/FilmicGrainPlugin'},
              {text: 'LUTPlugin', link: 'plugin/LUTPlugin'},
            ],
          },
          {
            text: 'Rendering Pipeline', collapsed: true,
            items: [
              {text: 'ProgressivePlugin', link: 'plugin/ProgressivePlugin'},
              {text: 'SSAAPlugin (Super Sampling Anti-Aliasing)', link: 'plugin/SSAAPlugin'},
              {text: 'DepthBufferPlugin', link: 'plugin/DepthBufferPlugin'},
              {text: 'NormalBufferPlugin', link: 'plugin/NormalBufferPlugin'},
              {text: 'GBufferPlugin', link: 'plugin/GBufferPlugin'},
              {text: 'SSAOPlugin (Screen Space Ambient Occlusion)', link: 'plugin/SSAOPlugin'},
              {text: 'ScreenSpaceDecalsPlugin', link: 'plugin/ScreenSpaceDecalsPlugin'},
              {text: 'TransmissionPlugin (Rough and Thick Glass)', link: 'plugin/TransmissionPlugin'},
              {text: 'CascadedShadowsPlugin (CSM)', link: 'plugin/CascadedShadowsPlugin'},
              {text: 'FrameFadePlugin', link: 'plugin/FrameFadePlugin'},
              {text: 'ViewOverridesPlugin', link: 'plugin/ViewOverridesPlugin'},
            ],
          },
          {
            text: 'Realistic Rendering (webgi)', collapsed: true,
            items: [
              {text: '@threepipe/webgi-plugins (Overview)', link: 'package/webgi-plugins'},
              {text: 'TemporalAAPlugin', link: 'plugin/TemporalAAPlugin'},
              {text: 'VelocityBufferPlugin', link: 'plugin/VelocityBufferPlugin'},
              {text: 'BloomPlugin', link: 'plugin/BloomPlugin'},
              {text: 'SSReflectionPlugin (Screen Space Reflections)', link: 'plugin/SSReflectionPlugin'},
              {text: 'SSContactShadowsPlugin', link: 'plugin/SSContactShadowsPlugin'},
              {text: 'DepthOfFieldPlugin', link: 'plugin/DepthOfFieldPlugin'},
              {text: 'SSGIPlugin (Screen Space Global Illumination)', link: 'plugin/SSGIPlugin'},
              {text: 'AnisotropyPlugin', link: 'plugin/AnisotropyPlugin'},
              {text: 'TriplanarUVMappingPlugin', link: 'plugin/TriplanarUVMappingPlugin'},
              {text: 'ThinFilmLayerPlugin', link: 'plugin/ThinFilmLayerPlugin'},
              {text: 'LayeredMaterialPlugin', link: 'plugin/LayeredMaterialPlugin'},
              {text: 'AdvancedGroundPlugin', link: 'plugin/AdvancedGroundPlugin'},
              {text: 'OutlinePlugin', link: 'plugin/OutlinePlugin'},
              {text: 'WatchHandsPlugin', link: 'plugin/WatchHandsPlugin'},
            ],
          },
          {
            text: 'Interaction', collapsed: true,
            items: [
              {text: 'DropzonePlugin', link: 'plugin/DropzonePlugin'},
              {text: 'PickingPlugin', link: 'plugin/PickingPlugin'},
              {text: 'BVHPlugin', link: 'plugin/BVHPlugin'},
              {text: 'GPUPickingPlugin', link: 'plugin/GPUPickingPlugin'},
              {text: 'LoadingScreenPlugin', link: 'plugin/LoadingScreenPlugin'},
              {text: 'FullScreenPlugin', link: 'plugin/FullScreenPlugin'},
              {text: 'InteractionPromptPlugin', link: 'plugin/InteractionPromptPlugin'},
              {text: 'TransformControlsPlugin', link: 'plugin/TransformControlsPlugin'},
              {text: 'PivotControlsPlugin', link: 'plugin/PivotControlsPlugin'},
              {text: 'PivotEditPlugin', link: 'plugin/PivotEditPlugin'},
              {text: 'ObjectConstraintsPlugin', link: 'plugin/ObjectConstraintsPlugin'},
              {text: 'UndoManagerPlugin', link: 'plugin/UndoManagerPlugin'},
              {text: 'EditorViewWidgetPlugin', link: 'plugin/EditorViewWidgetPlugin'},
              {text: 'DeviceOrientationControlsPlugin', link: 'plugin/DeviceOrientationControlsPlugin'},
              {text: 'PointerLockControlsPlugin', link: 'plugin/PointerLockControlsPlugin'},
              {text: 'ThreeFirstPersonControlsPlugin', link: 'plugin/ThreeFirstPersonControlsPlugin'},
            ],
          },
          {
            text: 'Animation', collapsed: true,
            items: [
              {text: 'AnimationObjectPlugin', link: 'plugin/AnimationObjectPlugin'},
              {text: 'GLTFAnimationPlugin', link: 'plugin/GLTFAnimationPlugin'},
              {text: 'PopmotionPlugin', link: 'plugin/PopmotionPlugin'},
              {text: 'CameraViewPlugin', link: 'plugin/CameraViewPlugin'},
              {text: 'TransformAnimationPlugin', link: 'plugin/TransformAnimationPlugin'},
            ],
          },
          {
            text: 'Material', collapsed: true,
            items: [
              {text: 'NoiseBumpMaterialPlugin', link: 'plugin/NoiseBumpMaterialPlugin'},
              {text: 'CustomBumpMapPlugin', link: 'plugin/CustomBumpMapPlugin'},
              {text: 'ClearcoatTintPlugin', link: 'plugin/ClearcoatTintPlugin'},
              {text: 'FragmentClippingExtensionPlugin', link: 'plugin/FragmentClippingExtensionPlugin'},
              {text: 'ParallaxMappingPlugin', link: 'plugin/ParallaxMappingPlugin'},
              {text: 'ProjectedDecalsPlugin', link: 'plugin/ProjectedDecalsPlugin'},
            ],
          },
          {
            text: 'Export', collapsed: true,
            items: [
              {text: 'CanvasSnapshotPlugin', link: 'plugin/CanvasSnapshotPlugin'},
              {text: 'CanvasRecorderPlugin', link: 'plugin/CanvasRecorderPlugin'},
              {text: 'AssetExporterPlugin', link: 'plugin/AssetExporterPlugin'},
              {text: 'FileTransferPlugin', link: 'plugin/FileTransferPlugin'},
            ],
          },
          {
            text: 'Extras', collapsed: true,
            items: [
              {text: 'ContactShadowGroundPlugin', link: 'plugin/ContactShadowGroundPlugin'},
              {text: 'HDRiGroundPlugin', link: 'plugin/HDRiGroundPlugin'},
              {text: 'VirtualCamerasPlugin', link: 'plugin/VirtualCamerasPlugin'},
              {text: 'Object3DWidgetsPlugin', link: 'plugin/Object3DWidgetsPlugin'},
              {text: 'Object3DGeneratorPlugin', link: 'plugin/Object3DGeneratorPlugin'},
              {text: 'GeometryGeneratorPlugin', link: 'plugin/GeometryGeneratorPlugin'},
              {text: 'RuntimeGeneratorPlugin', link: 'plugin/RuntimeGeneratorPlugin'},
              {text: 'ShapeTubeExtrudePlugin', link: 'plugin/ShapeTubeExtrudePlugin'},
              {text: 'PathToolPlugin', link: 'plugin/PathToolPlugin'},
              {text: 'HotspotUVPlugin', link: 'plugin/HotspotUVPlugin'},
              {text: 'DecalsPlugin', link: 'plugin/DecalsPlugin'},
              {text: 'GLTFKHRMaterialVariantsPlugin', link: 'plugin/GLTFKHRMaterialVariantsPlugin'},
              {text: 'SimplifyModifierPlugin', link: 'plugin/SimplifyModifierPlugin'},
              {text: 'MeshOptSimplifyModifierPlugin', link: 'plugin/MeshOptSimplifyModifierPlugin'},
            ],
          },
          {
            text: 'Configurator', collapsed: true,
            items: [
              {text: 'MaterialConfiguratorBasePlugin', link: 'plugin/MaterialConfiguratorBasePlugin'},
              {text: 'SwitchNodeBasePlugin', link: 'plugin/SwitchNodeBasePlugin'},
            ],
          },
          {
            text: 'UI', collapsed: true,
            items: [
              {text: 'RenderTargetPreviewPlugin', link: 'plugin/RenderTargetPreviewPlugin'},
              {text: 'GeometryUVPreviewPlugin', link: 'plugin/GeometryUVPreviewPlugin'},
              {text: 'PerfPanelPlugin', link: 'plugin/PerfPanelPlugin'},
              {text: 'TailwindCSSCDNPlugin', link: 'plugin/TailwindCSSCDNPlugin'},
              // {text: 'SceneUiConfigPlugin', link: 'plugin/SceneUiConfigPlugin'},
              // {text: 'ViewerUiConfigPlugin', link: 'plugin/ViewerUiConfigPlugin'},
            ],
          },
          {
            text: 'Base', collapsed: true,
            items: [
              {text: 'AAssetManagerProcessStatePlugin', link: 'plugin/AAssetManagerProcessStatePlugin'},
              {text: 'ACameraControlsPlugin', link: 'plugin/ACameraControlsPlugin'},
              {text: 'BaseGroundPlugin', link: 'plugin/BaseGroundPlugin'},
              {text: 'BaseImporterPlugin', link: 'plugin/BaseImporterPlugin'},
              {text: 'PipelinePassPlugin', link: 'plugin/PipelinePassPlugin'},
              {text: 'AScreenPassExtensionPlugin', link: 'plugin/AScreenPassExtensionPlugin'},
            ],
          },
        ]
      },
      {
        text: 'Packages', collapsed: false,
        items: [
          {text: 'WebGi Rendering Plugins', link: 'package/webgi-plugins'},
          {text: 'Tweakpane Plugin', link: 'package/plugin-tweakpane'},
          {text: 'Blueprint.js Plugin', link: 'package/plugin-blueprintjs'},
          {text: 'Tweakpane Editor Plugin', link: 'package/plugin-tweakpane-editor'},
          {text: 'Configurator Plugins', link: 'package/plugin-configurator'},
          {text: 'Geometry Generator Plugin', link: 'package/plugin-geometry-generator'},
          {text: 'glTF Transform Plugin', link: 'package/plugin-gltf-transform'},
          {text: 'Extra Importers Plugins', link: 'package/plugins-extra-importers'},
          {text: 'Network Plugin', link: 'package/plugin-network'},
          {text: 'Cloud Plugin (feedback, sign-in, drive)', link: 'package/plugin-cloud'},
          {text: 'Agent Socket Plugin (AI agents, MCP Apps)', link: 'package/plugin-agent-socket'},
          {text: 'Blend Importer Plugin', link: 'package/plugin-blend-importer'},
          {text: 'Gaussian Splatting Plugin', link: 'package/plugin-gaussian-splatting'},
          {text: 'svg-renderer Plugin', link: 'package/plugin-svg-renderer'},
          {text: '3D Tiles (OGC) Renderer Plugin', link: 'package/plugin-3d-tiles-renderer'},
          {text: 'Assimpjs Plugin', link: 'package/plugin-assimpjs'},
          {text: 'Path Tracing Plugin', link: 'package/plugin-path-tracing'},
          {text: 'Timeline UI Plugin', link: 'package/plugin-timeline-ui'},
          {text: 'React Three Fiber (r3f)', link: 'package/plugin-r3f'},
          {text: 'Troika Text Plugin (2D)', link: 'package/plugin-troika-text'},
          {text: 'Annotations Plugin', link: 'package/plugin-annotations'},
          {text: 'MaterialX Plugin', link: 'package/plugin-materialx'},
          {text: 'Rapier Physics', link: 'package/rapier'},
          {text: 'Cannon Physics', link: 'package/cannon'},
        ]
      },
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/repalash/threepipe' },
      { icon: 'twitter', link: 'https://twitter.com/repalash' }
    ],

    footer: {
      message: 'Threepipe - Next generation 3D toolkit for the web · <a href="https://threepipe.org/privacy">Privacy</a> · <a href="https://threepipe.org/terms">Terms</a>',
      copyright: 'Copyright © 2023-present, <a href="https://repalash.com/">repalash</a>. All rights reserved.',
    },

    // https://vitepress.dev/reference/default-theme-search#minisearch-options
    search: {
      provider: 'local',
      options: {
        miniSearch: {
          /**
           * @type {Pick<import('minisearch').Options, 'extractField' | 'tokenize' | 'processTerm'>}
           */
          options: {
            /* ... */
          },
          /**
           * @type {import('minisearch').SearchOptions}
           * @default
           * { fuzzy: 0.2, prefix: true, boost: { title: 4, text: 2, titles: 1 } }
           */
          searchOptions: {
            /* ... */
          }
        }
      }
    },


  }
})
