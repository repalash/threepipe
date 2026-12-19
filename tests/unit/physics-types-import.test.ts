/**
 * src/plugins/physics/types imports only types and its own constants: a deep import of it (a tool or a test that
 * takes `getPhysicsPlugin` without threepipe's entry) loads alone. It once value-imported EntityComponentPlugin, which
 * imports the physics components, which import it back: the import failed halfway. Its own file: vitest isolates files,
 * so no other import has loaded the modules before.
 */
import {expect, test} from 'vitest'

test('a deep import of physics/types loads alone', async() => {
    const t = await import('../../src/plugins/physics/types')
    expect(typeof t.getPhysicsPlugin).toBe('function')
    expect(t.physicsJointTypes).toContain('revolute')
    expect(t.physicsEventTypes).toContain('step')
})
