/**
 * AssetExporterPlugin.toJSON leaves out the encryption password: the plugin's settings go into the viewer config of
 * every exported file (an unencrypted one too) and into presets.
 */
import {beforeAll, describe, expect, it} from 'vitest'

let AssetExporterPlugin: typeof import('threepipe').AssetExporterPlugin
beforeAll(async() => {
    ({AssetExporterPlugin} = await import('threepipe'))
})

describe('AssetExporterPlugin.toJSON', () => {
    it('does not save exportOptions.encryptKey', () => {
        const plugin = new AssetExporterPlugin()
        plugin.exportOptions.encrypt = true
        plugin.exportOptions.encryptKey = 'secret-pw'
        const data = plugin.toJSON() as any
        expect(JSON.stringify(data)).not.toContain('secret-pw')
        expect(data.exportOptions.encryptKey).toBe('')
        expect(data.exportOptions.encrypt).toBe(true)
        expect(plugin.exportOptions.encryptKey).toBe('secret-pw') // the plugin keeps it
    })
})
