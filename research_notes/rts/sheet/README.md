# Asset sheet on the GPU host

`sheet.html` + `render.mjs`: every asset in `cases.json` (`[{name, file, label?, note?}]`, metres, +Y up) from a high RTS
camera, a close three-quarter view and in wireframe, with triangles, draws and material names read from the file.
Materials named `team*` are drawn in the team colour (`?team=#c0392b`).

    # on the GPU host (ij), in a folder holding sheet.html, render.mjs, cases.json, the GLBs, and `three` linked:
    ln -sfn ~/ij-work/tp-master/node_modules/three three
    node render.mjs . ./sheet.png <port> [cell=360&only=a,b]

Copy files there with `ij put '~/ij-work/<dir>/<file>' < <file>` and back with `ij get`; use your own folder and port.
