/* global monaco, pako, untar */

const monacoPrefix = 'file:///node_modules/'
const maxLevel = 2
const fileLoadState = {
    packages: new Map(), // name to version
    files: new Map(),
}

/** For the scripts in TypeScript and the ones in JavaScript */
function addLib (text, uri) {
    monaco.languages.typescript.typescriptDefaults.addExtraLib(text, uri);
    monaco.languages.typescript.javascriptDefaults.addExtraLib(text, uri);
}

export function registerFile (path, text, prefix = monacoPrefix) {
    path = prefix + path
    if(fileLoadState.files.has(path)) {
        console.warn('Replacing existing file', path, 'with new content');
    }
    fileLoadState.files.set(path, text)
    addLib(text, path);
}

export function urlToUri (absUrl) {
    return 'file:///' + absUrl
        .replace(/\\/g, '/')
        .replace(/https?:\/\//, '')
        .replace(/:/g, '/')
        .replace(/\?raw/g, '')
}

const scriptExt = /(?:\.d)?\.(?:ts|tsx|js|jsx|mjs)$/

/** The source of a file an example imports: `./x.js` is written as x.ts(x), or has an x.d.ts */
async function fetchSource (url) {
    const given = scriptExt.exec(url.pathname)?.[0], base = url.pathname.replace(scriptExt, '')
    for (const ext of !given || /^\.jsx?$/.test(given) ? ['.ts', '.tsx', '.d.ts', '.js'] : [given]) {
        const res = await fetch(new URL(base + ext + '?raw', url)).catch(() => null)
        if(res?.ok) return {ext, text: await res.text()}
    }
    return null
}

/**
 * Makes the files that a script imports by path known to the editor, and the ones those import.
 * @param {string} code the script
 * @param {URL} from where its files are on the site
 * @param {URL} as where the editor has the script (a copy of an example has a folder of its own)
 * @param {Set<string>} skip imports that the editor has open as files
 */
export async function loadImportedFiles (code, from, as, skip = new Set()) {
    const specs = new Set([...code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"?]+)['"]/g)].map(m => m[1]))
    await Promise.all([...specs].filter(s => !skip.has(s)).map(async spec => {
        const url = new URL(spec, from), uri = new URL(spec, as)
        if(fileLoadState.packages.has(uri.href)) return
        fileLoadState.packages.set(uri.href, {version: '<file>'})
        const source = await fetchSource(url)
        if(!source) {
            fileLoadState.packages.delete(uri.href)
            return
        }
        uri.pathname = uri.pathname.replace(scriptExt, '') + source.ext
        addLib(source.text, urlToUri(uri.href))
        await loadImportedFiles(source.text, url, uri)
    }))
}

const ignoredPackages = new Set([
    'three',
    // 'react',
    // 'react-dom',
    'react-reconciler',
    '@mediapipe/tasks-vision',
    'cross-spawn',
    'bidi-js',
    '@babel/runtime',
    '@monogrid/gainmap-js',
    'troika-three-text',
    '@types/webxr',
    'style-value-types',
    'tslib',
    'hey-listen',
    'framesync',
    '@types/wicg-file-system-access',
    '@webgpu/types',
    'meshoptimizer',
])

/** threepipe and its plugins as they are built for this site (scripts/generate-example-types.mjs), undefined if they are not here */
async function loadBuiltTypes (packageName) {
    if(!/^(threepipe$|@threepipe\/)/.test(packageName)) return undefined
    const res = await fetch(new URL('../types/' + packageName.replace('/', '__') + '.json', import.meta.url)).catch(() => null)
    return res?.ok ? res.json().catch(() => undefined) : undefined
}

/** The files of a package on npm. Kept in the browser's cache, where there is one: a sandboxed page has none. */
async function loadTarball (tarball) {
    const cacheKey = tarball.replace('https://', 'cc-')
    const cache = await Promise.resolve().then(() => caches.open('node-modules-tarball')).catch(() => null)
    const cached = await cache?.match(cacheKey).catch(() => null)
    if(cached) return untar(await cached.arrayBuffer())
    const buffer = await fetch(tarball).then(r => r.arrayBuffer())
    const decompressed = pako.inflate(buffer)
    await cache?.put(cacheKey, new Response(decompressed.buffer)).catch(() => null) // full
    return untar(decompressed.buffer)
}

function loadDependencies (packageName, dependencies, level) {
    for (const [key, value] of Object.entries(dependencies || {})) {
        let version = value
        version = version.replace(/^[\^~><=]+/, ''); // Remove leading operators
        version = version.split(/\s+/)[0]; // Take first part if there's a range (e.g., ">=0.1.0 <1.0.0")
        if(!version.includes('.')) version = 'latest'
        loadTypesFromTarGz(key, version, level + 1)
    }
}

/** Resolves when the package is there and its dependencies are on their way. */
export async function loadTypesFromTarGz (packageName, version1 = 'latest', level = 0) {
    // `@threepipe/rapier/plugin` is a file of the package
    if(!packageName.startsWith('react')) packageName = packageName.split('/').slice(0, packageName.startsWith('@') ? 2 : 1).join('/')
    if(packageName.startsWith('react/')) packageName = 'react'
    if(packageName.startsWith('react-dom')) packageName = 'react-dom'
    if(ignoredPackages.has(packageName)) return // too big, @types/three is already there...
    if(packageName === 'react') packageName = '@types/react'
    if(packageName === 'react-dom') packageName = '@types/react-dom'
    if(packageName === 'three') packageName = '@types/three'
    if(packageName === '@types/three' && !/^(npm:|https)/.test(version1)) return // only the fork, as threepipe names it

    // console.log('Loading package', packageName, 'version', version1, 'at level', level);
    if(fileLoadState.packages.has(packageName)) {
        const version = fileLoadState.packages.get(packageName).version || '0.0.0';
        if(version1 !== 'latest' && version1 !== version) {
            console.warn('Package already loaded with another version', packageName, 'current:', version, 'requested:', version1);
        }
        return;
    }
    if(level > maxLevel) {
        console.warn('Max level reached, skipping', packageName, 'at level', level);
        return;
    }
    fileLoadState.packages.set(packageName, {version: '<loading>'});
    // package.json - https://registry.npmjs.org/threepipe/latest
    // tgz - https://registry.npmjs.org/threepipe/-/threepipe-0.0.52.tgz
    // tgz - https://registry.npmjs.org/@threepipe/plugin-tweakpane/-/plugin-tweakpane-0.6.2.tgz

    // json - https://registry.npmjs.org/@threepipe/plugin-tweakpane/latest
    await (async ()=>{
        const built = await loadBuiltTypes(packageName)
        if(built) {
            fileLoadState.packages.set(packageName, built.package);
            loadDependencies(packageName, built.package.dependencies, level)
            registerFile(packageName + '/package.json', JSON.stringify(built.package));
            registerFile(packageName + '/index.d.ts', `export * from './${built.package.types}';`);
            for (const [name, text] of Object.entries(built.files)) registerFile(packageName + '/' + name, text);
            return
        }

        let tarball
        if(version1 === 'latest') {
            let url = 'https://registry.npmjs.org/' + packageName + '/latest'
            const jsonText = await fetch(url).catch(e => null)
            if (!jsonText?.ok) {
                console.error('Unable to load package', packageName)
                return
            }
            const packageJson = await jsonText.json()
            const version = packageJson.version;
            tarball = 'https://registry.npmjs.org/' + packageName + '/-/' + packageName.split('/').pop() + '-' + version + '.tgz';
        }else {
            // todo
            const alias = /^npm:(.+)@([^@]+)$/.exec(version1) // another package under this name: npm:three-types-modded@0.168.10005
            if(alias)
                tarball = 'https://registry.npmjs.org/' + alias[1] + '/-/' + alias[1].split('/').pop() + '-' + alias[2] + '.tgz';
            else if(version1.startsWith('http'))
                tarball = 'https://cors-proxy.r2cache.com/' + version1;
            else
                tarball = 'https://registry.npmjs.org/' + packageName + '/-/' + packageName.split('/').pop() + '-' + version1 + '.tgz';
        }

        let files
        try {
            files = await loadTarball(tarball)
        }catch (e) {
            console.error(e)
            console.error('Unable to load tarball for', packageName, version1);
            return
        }
        // const tarEntry = Object.values(ungzipped)[0]; // Usually only one .tar inside .tgz
        // const files = fflate.untarSync(tarEntry);

        // https://stackoverflow.com/questions/43058191/how-to-use-addextralib-in-monaco-with-an-external-type-definition
        // https://github.com/Microsoft/monaco-editor/issues/1415
        // packageName = '@types/' + packageName;
        let packageJsonS = ''
        const contents = []
        let hasTypes = false
        for (const file of files) {
            try {
                // name "package/dist/assetmanager/import/ZipLoader.d.ts"
                const pp = packageName.split('/').pop() + '/'
                // Adjust to remove leading "package/" if needed
                const name = file.name.startsWith('package/') ? file.name.slice(8) :
                    file.name.startsWith(pp) ? file.name.slice(pp.length) : file.name;
                if (name === 'package.json') {
                    packageJsonS = new TextDecoder().decode(file.buffer);
                }

                else if (true
                    || name.startsWith('dist/')
                    || name.startsWith('index.')
                    || name.endsWith('.ts')
                    // || name.endsWith('.map')
                    // || name.endsWith('.json')
                    // || name.endsWith('.js')
                ) {
                    const content = new TextDecoder().decode(file.buffer);
                    const virtualPath = name;
                    // fileLoadState.files.set(virtualPath, content)
                    contents.push([virtualPath, content]);
                }

                if(name === 'index.d.ts') hasTypes = name
            }catch(e) {
                console.error('Error while adding file', file.name.replace(/^package\//, packageName), e);
            }
        }
        // console.log(contents)

        if(packageJsonS) {
            const packageJson = JSON.parse(packageJsonS);
            fileLoadState.packages.set(packageName, packageJson);
            registerFile(packageName + '/package.json', packageJsonS);
            const typesFile = packageJson.types || packageJson.typings;
            if (typesFile && !hasTypes) {
                const types = `export * from './${typesFile}';`// + `\nexport { default } from './${typesFile}';`;
                // const types = `export * from './dist/index';`// + `\nexport { default } from './${typesFile}';`;
                // fileContents[typesPath] = types
                registerFile(packageName + '/index.d.ts', types);
            }else if(typesFile && hasTypes !== typesFile) {
                // console.warn('Package', packageName, 'has types file', typesFile, 'but also has index.d.ts file', hasTypes, 'skipping', packageName);
            }
            loadDependencies(packageName, packageJson.dependencies, level)
            for (const content of contents) {
                registerFile(packageName + '/' + content[0], content[1]);
            }
        }else {
            console.error('No package.json found in tarball for', packageName, version1, 'skipping', tarball, contents);
        }
    })()
}
