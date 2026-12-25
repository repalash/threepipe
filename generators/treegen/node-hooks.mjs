// Resolves the build's alias (treegen-src/: the library's src) for scripts that run src/treegen.js in plain Node: load it
// before them (node --import ./generators/treegen/node-hooks.mjs …), since a module's static imports resolve first
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'

const src = pathToFileURL(new URL('./node_modules/threejs-tree-gen/src/', import.meta.url).pathname).href
registerHooks({
    resolve(specifier, context, next) {
        return next(specifier.startsWith('treegen-src/') ? src + specifier.slice('treegen-src/'.length) : specifier, context)
    },
})
