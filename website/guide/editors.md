---
prev:
    text: 'Getting Started'
    link: './getting-started'

next:
    text: 'Features'
    link: './features'
---

<script setup>
import {editorShot, editorUrl, shots, tweakpaneEditorUrl} from '../.vitepress/theme/home/assets.js'
</script>

# Editors in threepipe

Choose an editor for the task. Both read the viewer and plugin `uiConfig`, so the controls follow the plugins you install.

## Tweakpane Editor

Open the coupe and drag to see it from the side. In **Viewer**, change **Environment Rotation**. Watch the strip of light move from the hood to the door while the car stays still.

<p><a :href="tweakpaneEditorUrl('coupe', '../examples/')" target="_self"><img :src="shots + 'tweakpane.webp'" alt="Silver coupe and render controls in the Tweakpane Editor"></a></p>

<p><a :href="tweakpaneEditorUrl('coupe', '../examples/')" target="_self">Open the coupe</a> · <a href="../examples/#tweakpane-editor/" target="_self">Add Tweakpane to your viewer</a></p>

## threepipe Editor

For a complete scene, use the [threepipe Editor](https://editor.threepipe.org/). The scene tree and property panels let you move between objects, materials, lights and cameras.

<p><a :href="editorUrl('lamp')"><img :src="editorShot" alt="Studio lamp in the standalone threepipe Editor"></a></p>

1. Drop in a GLB or <a :href="editorUrl('lamp')">start with the studio lamp</a>.
2. Set the lighting, choose a camera view and adjust the post-processing plugins.
3. Export a GLB with the scene settings. Load it into a viewer with the same plugins to restore the setup.

[Browse models and environments](./asset-catalog.md) · [Create a viewer](./getting-started.md)
