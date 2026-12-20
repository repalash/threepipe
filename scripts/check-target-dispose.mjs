// Render targets are disposed explicitly: `target.dispose()` without an argument is an error (part of `npm run lint`).
//
// It frees the GPU memory but the render manager keeps the target and resizes it (three.js calls dispose() on each resize,
// so that has to be the default), which leaks a target that is not used again. Write what is meant:
// - done with the target: `renderManager.disposeTarget(target)`, or `target.dispose(true)`
// - it is used again: `renderManager.disposeTarget(target, false)`, or `target.dispose(false)`
//
// By type, not by name, which oxlint's JavaScript rules cannot do. Not reported, since the render manager never tracks them:
// a target the same file makes with `new WebGLRenderTarget()`, and one in a property three.js declares (`light.shadow.map`).
// A value typed `any` is not seen.
import path from 'node:path'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
const config = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, root)
const files = ['src', 'plugins'].flatMap(dir => ts.sys.readDirectory(path.join(root, dir), ['.ts'],
    ['**/node_modules', '**/dist', '**/*.test.ts'], [dir === 'src' ? '**/*.ts' : '*/src/**/*.ts']))
const program = ts.createProgram(files, {
    ...config.options, noEmit: true, skipLibCheck: true,
    paths: {...config.options.paths, threepipe: [path.join(root, 'src/index.ts')]}, // the source, so no build is needed
})
const checker = program.getTypeChecker()

function isRenderTarget(type, depth = 0) {
    if (!type || depth > 6) return false
    if (type.isUnionOrIntersection()) return type.types.some(t => isRenderTarget(t, depth + 1))
    if (/^(I|WebGL\w*)?RenderTarget$/.test(type.symbol?.name ?? '')) return true
    return (type.isClassOrInterface() ? checker.getBaseTypes(type) : []).some(t => isRenderTarget(t, depth + 1))
}

const symbolOf = node => checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node)

const ownTargetsOf = new Map()

/** The variables and properties that the file sets to a `new ...RenderTarget()` */
function ownTargets(file) {
    if (ownTargetsOf.has(file)) return ownTargetsOf.get(file)
    const own = new Set()
    ownTargetsOf.set(file, own)
    const isNew = node => node && ts.isNewExpression(node) && /RenderTarget$/.test(node.expression.getText(file))
    const visit = node => {
        if ((ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) && isNew(node.initializer)) own.add(symbolOf(node.name))
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && isNew(node.right)) own.add(symbolOf(node.left))
        ts.forEachChild(node, visit)
    }
    visit(file)
    return own
}

let seen = 0
const errors = []
function checkFile(file) {
    const visit = node => {
        ts.forEachChild(node, visit)
        if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'dispose') return
        let target = node.expression.expression
        while (ts.isNonNullExpression(target) || ts.isParenthesizedExpression(target)) target = target.expression
        if (target.kind === ts.SyntaxKind.SuperKeyword) return
        if (!isRenderTarget(checker.getNonNullableType(checker.getTypeAtLocation(target)))) return
        seen++
        if (node.arguments.length) return
        const symbol = symbolOf(target)
        if (symbol?.declarations?.some(d => /\/node_modules\//.test(d.getSourceFile().fileName))) return
        if (symbol && ownTargets(file).has(symbol)) return
        const {line, character} = file.getLineAndCharacterOfPosition(node.getStart(file))
        errors.push(`${path.relative(root, file.fileName)}:${line + 1}:${character + 1}  ${node.getText(file)}`)
    }
    visit(file)
}

for (const fileName of files) {
    const file = program.getSourceFile(fileName)
    if (file && !file.isDeclarationFile) checkFile(file)
}

if (!seen) errors.push('no render target found at all: the types did not resolve, the check is broken')
if (errors.length) {
    console.error(`Render targets disposed without saying whether they are used again (see ${path.relative(root, import.meta.filename)}):\n  ${errors.join('\n  ')}\n\n`
        + 'Done with it: renderManager.disposeTarget(target). Used again: renderManager.disposeTarget(target, false).')
    process.exit(1)
}
