// The versions of the published packages and of the site at a git commit, for the scripts that decide what a change
// publishes or deploys (site-deploy-check.mjs, pr-release-check.mjs).

import {execFileSync} from 'node:child_process'

export const run = (cmd, args) => execFileSync(cmd, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim()
export const tryRun = (cmd, args) => {
    try {
        return run(cmd, args)
    } catch {
        return null
    }
}

/**
 * name -> {version, private, publishTag} of the site (`website`, website/package.json) and every package (the core and
 * each plugin) at a commit. The plugin templates are left out, as in publish.yml.
 */
export function versions(sha) {
    const dirs = ['.', 'website', ...run('git', ['ls-tree', '--name-only', sha, 'plugins/']).split('\n')
        .filter(d => d && !d.startsWith('plugins/plugin-template-'))]
    const out = new Map()
    for (const dir of dirs) {
        const text = tryRun('git', ['show', `${sha}:${dir === '.' ? '' : dir + '/'}package.json`])
        if (!text) continue
        const p = JSON.parse(text)
        out.set(dir === 'website' ? 'website' : p.name, {version: p.version, private: !!p.private, publishTag: p.publishConfig?.tag})
    }
    return out
}
