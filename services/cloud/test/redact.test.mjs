import {test} from 'node:test'
import assert from 'node:assert/strict'
import {redactLog} from '../src/env.ts'

test('redactLog', () => {
    assert.equal(redactLog('--> GET /api/v1/access/Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z/key 200 3ms'), '--> GET /api/v1/access/…/key 200 3ms')
    assert.equal(redactLog('{"path":"/_files/t/1793000000.c2lnbmF0dXJlLXZhbHVlLTEyMzQ1/d/jane/abc/scene.glb"}'), '{"path":"/_files/t/…/d/jane/abc/scene.glb"}')
    // the link form since #189: the code after agents.md#, e.g. pasted into a logged error field
    assert.equal(redactLog('{"error":"tried https://cloud.threepipe.org/api/v1/access/agents.md#Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z"}'), '{"error":"tried https://cloud.threepipe.org/api/v1/access/agents.md#…"}')
    // an invite link (src/invites.ts), the code after /invite#
    assert.equal(redactLog('{"error":"tried https://cloud.threepipe.org/invite#Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z"}'), '{"error":"tried https://cloud.threepipe.org/invite#…"}')
    assert.equal(redactLog('GET /invite 200'), 'GET /invite 200')
    assert.equal(redactLog('GET /api/v1/access/agents.md 200'), 'GET /api/v1/access/agents.md 200')
    assert.equal(redactLog('POST /api/v1/access/key 200'), 'POST /api/v1/access/key 200')
    assert.equal(redactLog('GET /api/v1/drive/items/abc 200'), 'GET /api/v1/drive/items/abc 200')
})
