// The release check of a pull request (.github/workflows/pr-check.yml): a merge into master, next or a lane/rNNN
// branch publishes every package version that is not on npm yet (publish.yml), and a merge into master deploys
// threepipe.org when website/package.json's version changes (deploy-pages.yml). So a pull request that changes a
// version is a release, and needs the `release` label: then the merge is meant to publish, not a version bumped by
// mistake in a feature PR. It lists what the merge publishes or deploys in the job summary.
//
// Usage: node scripts/pr-release-check.mjs <base branch> <merge-base sha> <head sha> <labels, comma-separated>
// Exits 1 when a version changes without the label. A label without a version change is a warning.

import {appendFileSync} from 'node:fs'
import {versions} from './package-versions.mjs'

export const RELEASE_LABEL = 'release'

/** The npm dist-tag a merge into the branch publishes to (publish.yml channel-guard), or null for a branch that publishes nothing */
export function channelOf(branch) {
    if (branch === 'master') return 'latest'
    if (branch === 'next') return 'next'
    const lane = /^lane\/(r[0-9]+)$/.exec(branch)
    return lane ? 'three-' + lane[1] : null
}

/**
 * What a pull request releases, from the versions at the merge base and at its head (`versions()` maps): the public
 * packages whose version changed or that are new, and the site's version when the base is master.
 */
export function releaseOf(branch, before, after) {
    const packages = []
    let site
    for (const [name, {version, private: priv}] of after) {
        const was = before.get(name)?.version
        if (was === version) continue
        if (name === 'website') {
            if (branch === 'master') site = {from: was, to: version}
        } else if (!priv) packages.push({name, from: was, to: version})
    }
    return {packages, site}
}

/** The result of the check: ok, and the lines of the summary */
export function checkRelease(branch, release, labels) {
    const tag = channelOf(branch)
    const labelled = labels.includes(RELEASE_LABEL)
    const lines = []
    const changes = release.packages.length + (release.site ? 1 : 0)
    if (release.packages.length) {
        lines.push(`Merging into \`${branch}\` publishes to npm (dist-tag \`${tag}\`), after the approval of npm-publish:`, '')
        for (const p of release.packages) lines.push(`- \`${p.name}\` ${p.from ?? '(new)'} → ${p.to}`)
        lines.push('')
    }
    if (release.site) lines.push(`Merging deploys threepipe.org: the site version ${release.site.from ?? '(new)'} → ${release.site.to}.`, '')
    if (!changes) {
        lines.push('No package or site version changes: the merge publishes and deploys nothing.')
        if (labelled) lines.push('', `::warning::The \`${RELEASE_LABEL}\` label is set, but no version changes.`)
        return {ok: true, lines}
    }
    if (labelled) {
        lines.push(`The \`${RELEASE_LABEL}\` label is set: this is a release.`)
        return {ok: true, lines}
    }
    lines.push(`::error::This pull request changes a version, so its merge releases. Add the \`${RELEASE_LABEL}\` label if it is meant to; ` +
        'else take the version change out (versions change only in a release pull request: CONTRIBUTING.md, Publishing).')
    return {ok: false, lines}
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const [branch, base, head, labels = ''] = process.argv.slice(2)
    if (!branch || !base || !head) {
        console.error('usage: node scripts/pr-release-check.mjs <base branch> <merge-base sha> <head sha> <labels>')
        process.exit(2)
    }
    if (!channelOf(branch)) {
        console.log(`A merge into ${branch} publishes nothing (only master, next and lane/rNNN do).`)
        process.exit(0)
    }
    const {ok, lines} = checkRelease(branch, releaseOf(branch, versions(base), versions(head)), labels.split(',').map(l => l.trim()).filter(Boolean))
    for (const line of lines) console.log(line)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.filter(l => !l.startsWith('::')).join('\n') + '\n')
    process.exit(ok ? 0 : 1)
}
