import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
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
test('binary or non-JSON bodies never throw', () => {
  let out
  assert.doesNotThrow(() => { out = redactCapture({ method: 'GET', url: '/f', status: 200, responseBody: '\u0000ÿ%PDF' }) })
  assert.equal(out.method, 'GET')
  assert.equal(out.url, '/f')
  assert.equal(typeof out.responseBody, 'string')
})
test('bodies over 20 kB are truncated with a marker', () => assert.match(redactCapture({ method: 'GET', url: '/', status: 200, responseBody: 'a'.repeat(30000) }).responseBody, /\[truncated 10000 bytes\]$/))

test('form-encoded bodies have sensitive fields redacted', () => {
  const out = redactCapture({ method: 'POST', url: '/', status: 200, requestBody: 'username=a&password=p&csrf_token=t&page=2' })
  const p = new URLSearchParams(out.requestBody)
  assert.equal(p.get('password'), '[redacted]')
  assert.equal(p.get('csrf_token'), '[redacted]')
  assert.equal(p.get('username'), 'a')
  assert.equal(p.get('page'), '2')
})
test('absolute URLs lose userinfo', () => {
  const out = redactCapture({ method: 'GET', url: 'https://user:pass@example.com/a?page=2', status: 200 })
  assert.equal(out.url, 'https://example.com/a?page=2')
})
test('hash fragments with sensitive params are redacted', () => {
  const out = redactCapture({ method: 'GET', url: 'https://example.com/cb#access_token=x&state=s', status: 200 })
  assert.doesNotMatch(out.url, /=x(&|$)/)
  assert.match(out.url, /state=s/)
  assert.match(out.url, /access_token=%5Bredacted%5D/)
})
test('URL-valued headers under benign names are redacted', () => {
  const out = redactCapture({ method: 'GET', url: '/', status: 302, responseHeaders: { Location: 'https://x.com/cb?code=abc&state=s', Referer: 'https://x.com/p?token=t' } })
  assert.equal(out.responseHeaders.Location, 'https://x.com/cb?code=%5Bredacted%5D&state=s')
  assert.equal(out.responseHeaders.Referer, 'https://x.com/p?token=%5Bredacted%5D')
})
test('redaction happens before truncation', () => {
  const body = JSON.stringify({ pad: 'a'.repeat(25000), password: 'hunter2' })
  const out = redactCapture({ method: 'POST', url: '/', status: 200, responseBody: body })
  assert.doesNotMatch(out.responseBody, /hunter2/)
  assert.match(out.responseBody, /\[truncated \d+ bytes\]$/)
  const big = JSON.stringify({ password: 'hunter2', pad: 'a'.repeat(25000) })
  assert.doesNotMatch(redactCapture({ method: 'POST', url: '/', status: 200, responseBody: big }).responseBody, /hunter2/)
})

const CLI = fileURLToPath(new URL('../redact.mjs', import.meta.url))
test('CLI redacts an array of captures', () => {
  const input = JSON.stringify([{ method: 'GET', url: '/a?token=abc', status: 200 }])
  const r = spawnSync('node', [CLI], { input, encoding: 'utf8' })
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout)
  assert.equal(out.length, 1)
  assert.equal(out[0].url, '/a?token=%5Bredacted%5D')
})
test('CLI rejects non-array input without echoing it', () => {
  const r = spawnSync('node', [CLI], { input: JSON.stringify({ secret: 'SUPERSECRETVALUE' }), encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.doesNotMatch(r.stderr, /SUPERSECRETVALUE/)
})
