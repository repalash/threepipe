// Whether threepipe.org is deployed (.github/workflows/deploy-pages.yml), from the commit it shows now and the commit
// that would replace it. It deploys when a version changed since then: the site's own (website/package.json, for the
// guide, the articles and the examples) or a package's (the core or a plugin; a new package counts). A changed
// package version must be on npm first, so the API docs never show a version that cannot be installed: until then the
// run is skipped with a notice, and the run after the release (publish.yml) deploys.
//
// Usage: node scripts/site-deploy-check.mjs <deployed sha, or '' for none> <sha> [--force]
// --force (a manual run) deploys whatever changed. Writes deploy=true|false to $GITHUB_OUTPUT when set.

import {appendFileSync} from 'node:fs'
import {tryRun, versions} from './package-versions.mjs'

const args = process.argv.slice(2)
const force = args.includes('--force')
const [from = '', to] = args.filter(a => !a.startsWith('--'))
if (!to) {
    console.error('usage: node scripts/site-deploy-check.mjs <deployed sha, or \'\'> <sha> [--force]')
    process.exit(2)
}

function decide() {
    if (!from) return {deploy: true, why: ['no deployment of threepipe.org found']}
    // the checkout is shallow: fetch the deployed commit to read its versions
    if (tryRun('git', ['cat-file', '-e', from + '^{commit}']) === null && tryRun('git', ['fetch', '--quiet', '--depth=1', 'origin', from]) === null)
        return {deploy: true, why: [`the deployed commit ${from} is not in the repository`]}

    const before = versions(from)
    const after = versions(to)
    const site = []
    const packages = []
    for (const [name, {version, private: priv}] of after) {
        if (before.get(name)?.version === version) continue
        if (name === 'website') site.push(`the site ${before.get(name)?.version ?? 'none'} -> ${version}`)
        else if (!priv) packages.push({name, version})
    }
    const why = [...site, ...packages.map(p => `${p.name} ${before.get(p.name)?.version ?? 'new'} -> ${p.version}`)]
    if (!why.length) return {deploy: force, why: [force ? 'a manual run, no version changed' : 'no version changed since ' + from]}
    if (force) return {deploy: true, why: ['a manual run', ...why]}

    const waiting = packages.filter(p => tryRun('npm', ['view', `${p.name}@${p.version}`, 'version']) !== p.version)
    if (waiting.length) return {
        deploy: false, why, notice: `Not deployed yet: ${waiting.map(p => p.name + '@' + p.version).join(', ')} not on npm. ` +
            'The run after the release (publish.yml) deploys; a manual run deploys now.',
    }
    return {deploy: true, why}
}

const {deploy, why, notice} = decide()
for (const line of why) console.log(line)
if (notice) console.log('::notice::' + notice)
console.log(deploy ? `deploy ${to}` : 'no deploy')
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`)
