/**
 * The release check of pull requests (scripts/pr-release-check.mjs, .github/workflows/pr-check.yml): a pull request
 * that changes a package or site version needs the `release` label, since its merge publishes or deploys.
 */
import {describe, expect, it} from 'vitest'
import {channelOf, checkRelease, releaseOf} from '../../scripts/pr-release-check.mjs'

interface V {version: string, private: boolean}
const map = (entries: Record<string, V>) => new Map(Object.entries(entries))
const pub = (version: string): V => ({version, private: false})
const priv = (version: string): V => ({version, private: true})

describe('pr-release-check', () => {
    it('knows which branches publish, and to which dist-tag', () => {
        expect(channelOf('master')).toBe('latest')
        expect(channelOf('next')).toBe('next')
        expect(channelOf('lane/r187')).toBe('three-r187')
        expect(channelOf('feat/something')).toBeNull() // a stacked pull request: its merge publishes nothing
        expect(channelOf('dev')).toBeNull()
    })

    it('a changed or new public package is released; private packages and unchanged ones are not', () => {
        const before = map({'threepipe': pub('0.7.0'), '@threepipe/a': pub('1.0.0'), '@threepipe/p': priv('0.1.0'), 'website': priv('1.0.0')})
        const after = map({'threepipe': pub('0.7.0'), '@threepipe/a': pub('1.1.0'), '@threepipe/new': pub('0.1.0'), '@threepipe/p': priv('0.2.0'), 'website': priv('1.0.0')})
        expect(releaseOf('master', before, after)).toEqual({
            packages: [{name: '@threepipe/a', from: '1.0.0', to: '1.1.0'}, {name: '@threepipe/new', from: undefined, to: '0.1.0'}],
            site: undefined,
        })
    })

    it('the site version counts on master only (threepipe.org deploys from master)', () => {
        const before = map({'website': priv('1.0.0')}), after = map({'website': priv('1.0.1')})
        expect(releaseOf('master', before, after).site).toEqual({from: '1.0.0', to: '1.0.1'})
        expect(releaseOf('lane/r187', before, after).site).toBeUndefined()
    })

    it('fails a version change without the label, passes with it, and lists what the merge releases', () => {
        const release = {packages: [{name: '@threepipe/a', from: '1.0.0', to: '1.1.0'}], site: {from: '1.0.0', to: '1.0.1'}}
        const without = checkRelease('master', release, ['lane'])
        expect(without.ok).toBe(false)
        expect(without.lines.join('\n')).toContain('`@threepipe/a` 1.0.0 → 1.1.0')
        expect(without.lines.join('\n')).toContain('dist-tag `latest`')
        expect(without.lines.join('\n')).toContain('the site version 1.0.0 → 1.0.1')
        expect(without.lines.some(l => l.startsWith('::error::'))).toBe(true)
        expect(checkRelease('master', release, ['release']).ok).toBe(true)
    })

    it('no version change passes, with a warning when the label is set anyway', () => {
        const none = {packages: [], site: undefined}
        expect(checkRelease('master', none, []).ok).toBe(true)
        const labelled = checkRelease('master', none, ['release'])
        expect(labelled.ok).toBe(true)
        expect(labelled.lines.some(l => l.startsWith('::warning::'))).toBe(true)
    })
})
