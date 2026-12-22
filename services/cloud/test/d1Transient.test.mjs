import {test} from 'node:test'
import assert from 'node:assert/strict'
import {HTTPException} from 'hono/http-exception'
import {d1Transient} from '../src/env.ts'

test('d1Transient: D1 errors a retry may get past, raw or as teenybase wraps them', () => {
    // our own query: D1's error as it is
    assert.equal(d1Transient(new Error('D1_ERROR: D1 DB is overloaded. Requests queued for too long.')), true)
    assert.equal(d1Transient(new Error('D1_ERROR: Network connection lost.')), true)
    // teenybase's D1Error: "SQL Error", D1's message in errorMessage, the error in cause
    const wrapped = Object.assign(new Error('SQL Error'), {errorMessage: 'D1 DB is overloaded. Too many requests queued.', cause: new Error('D1_ERROR: D1 DB is overloaded. Too many requests queued.')})
    assert.equal(d1Transient(wrapped), true)
    assert.equal(d1Transient(Object.assign(new Error('SQL Error'), {cause: new Error('D1_ERROR: Internal error in D1 DB storage caused object to be reset.')})), true)
    // not one to retry: a constraint, a bad query, no error
    assert.equal(d1Transient(Object.assign(new Error('SQL Error'), {errorMessage: 'UNIQUE constraint failed: scopes.scope'})), false)
    assert.equal(d1Transient(new Error('no such column: x')), false)
    assert.equal(d1Transient(undefined), false)
    // an HTTP error whose message holds what a user sent (a file named like a D1 error): not one to retry
    assert.equal(d1Transient(new HTTPException(400, {message: 'Network connection lost is not in the manifest of a/0123/'})), false)
    assert.equal(d1Transient(Object.assign(new Error('D1 DB is overloaded'), {status: 400})), false)
    // teenybase's ProcessError for several D1 errors at once: a status, and the D1 error as its cause
    assert.equal(d1Transient(Object.assign(new Error('D1Errors - Multiple errors'), {status: 400, cause: new Error('D1_ERROR: D1 DB is overloaded. Too many requests queued.')})), true)
    assert.equal(d1Transient(Object.assign(new Error('D1Errors - Multiple errors'), {status: 400, cause: new Error('UNIQUE constraint failed')})), false)
    // ... whose cause is a teenybase D1Error ("SQL Error", D1's message in errorMessage)
    assert.equal(d1Transient(Object.assign(new Error('D1Errors - Multiple errors'), {status: 400, cause: Object.assign(new Error('SQL Error'), {errorMessage: 'D1_ERROR: Network connection lost.'})})), true)
    assert.equal(d1Transient(Object.assign(new Error('D1Errors - Multiple errors'), {status: 400, cause: Object.assign(new Error('SQL Error'), {errorMessage: 'UNIQUE constraint failed: scopes.scope'})})), false)
})
