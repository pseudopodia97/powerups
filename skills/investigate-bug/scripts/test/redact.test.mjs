import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redactCapture } from '../redact.mjs'

test('sensitive headers are replaced', () => {
  const out = redactCapture({ method: 'PUT', url: '/x', status: 400, requestHeaders: { Authorization: 'Bearer abc', Cookie: 's=1', 'X-Api-Key': 'k' } })
  assert.deepEqual(out.requestHeaders, { Authorization: '[redacted]', Cookie: '[redacted]', 'X-Api-Key': '[redacted]' })
})
test('JSON body keys matching token|secret|password|session are redacted at any depth', () => {
  const out = redactCapture({ method: 'POST', url: '/login', status: 200, responseBody: JSON.stringify({ user: { name: 'a', accessToken: 't' }, password: 'p' }) })
  assert.deepEqual(JSON.parse(out.responseBody), { user: { name: 'a', accessToken: '[redacted]' }, password: '[redacted]' })
})
test('JWT-shaped strings in non-JSON bodies are redacted', () => assert.doesNotMatch(redactCapture({ method: 'GET', url: '/', status: 200, responseBody: 'x eyJhbGciOi.eyJzdWIiOi.c2ln y' }).responseBody, /eyJ/))
test('query parameters named token or key are redacted in the url', () => assert.equal(redactCapture({ method: 'GET', url: '/a?token=abc&page=2', status: 200 }).url, '/a?token=%5Bredacted%5D&page=2'))
test('binary or non-JSON bodies never throw', () => assert.doesNotThrow(() => redactCapture({ method: 'GET', url: '/f', status: 200, responseBody: '\u0000ÿ%PDF' })))
test('bodies over 20 kB are truncated with a marker', () => assert.match(redactCapture({ method: 'GET', url: '/', status: 200, responseBody: 'a'.repeat(30000) }).responseBody, /\[truncated 10000 bytes\]$/))
