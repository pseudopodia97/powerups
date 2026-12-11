import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { login } from '../login.mjs'

const PW = 's3cret-pw'
const statePath = join(mkdtempSync(join(tmpdir(), 'login-')), 'state', 'dev.json')

const cfg = () => ({
  dev: {
    baseUrl: 'https://dev.example.com',
    allowedHosts: ['dev.example.com'],
    login: {
      url: 'https://dev.example.com/login',
      usernameEnv: 'REPRO_USERNAME',
      passwordEnv: 'REPRO_PASSWORD',
      usernameSelector: '#email',
      passwordSelector: '#password',
      submitSelector: 'button[type=submit]',
      loggedInCheck: '/dashboard',
    },
  },
})
const creds = () => ({ REPRO_USERNAME: 'tester', REPRO_PASSWORD: PW })

function fake({ finalUrl = 'https://dev.example.com/dashboard', failFill = false, closed = [] } = {}) {
  return {
    async launch() {
      return {
        async newContext() {
          return {
            async newPage() {
              return {
                async goto() {},
                async fill(sel, value) {
                  if (failFill) throw new Error(`Timeout filling ${sel} with "${value}"`)
                },
                async click() {},
                async waitForURL() {},
                url: () => finalUrl,
              }
            },
            async storageState({ path }) {
              writeFileSync(path, '{}')
            },
          }
        },
        async close() {
          closed.push(true)
        },
      }
    },
  }
}

const scenarios = () => [
  { config: cfg(), env: creds(), statePath, chromium: fake() },
  { config: cfg(), env: creds(), statePath, chromium: fake({ finalUrl: 'https://login.sso-provider.com/authorize' }) },
  { config: cfg(), env: creds(), statePath, chromium: fake({ failFill: true }) },
]

test('missing env var names the variable, not a value', async () => {
  const r = await login({ config: cfg(), env: { REPRO_USERNAME: 'u' }, statePath, chromium: fake() })
  assert.deepEqual(r, { ok: false, reason: 'environment variable REPRO_PASSWORD is not set' })
})
test('an empty env var counts as missing', async () => {
  const r = await login({ config: cfg(), env: { REPRO_USERNAME: 'u', REPRO_PASSWORD: '' }, statePath, chromium: fake() })
  assert.match(r.reason, /REPRO_PASSWORD is not set/)
})
test('successful login saves state with mode 0600 and closes the browser', async () => {
  const closed = []
  const r = await login({ config: cfg(), env: creds(), statePath, chromium: fake({ closed }) })
  assert.deepEqual(r, { ok: true })
  assert.equal(statSync(statePath).mode & 0o777, 0o600)
  assert.equal(closed.length, 1)
})
test('ending on a host outside allowedHosts fails and names the host', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath: statePath + '.x', chromium: fake({ finalUrl: 'https://login.sso-provider.com/authorize' }) })
  assert.deepEqual(r, { ok: false, reason: 'login ended on login.sso-provider.com, which is not in dev.allowedHosts' })
})
test('loggedInCheck not reached fails without saving state', async () => {
  const p = statePath + '.y'
  const r = await login({ config: cfg(), env: creds(), statePath: p, chromium: fake({ finalUrl: 'https://dev.example.com/login?error=1' }) })
  assert.equal(r.ok, false)
  assert.equal(existsSync(p), false)
})
test('a playwright error is replaced by the step name', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath: statePath + '.z', chromium: fake({ failFill: true }) })
  assert.deepEqual(r, { ok: false, reason: 'login failed at fill username' })
})
test('no result or thrown error ever contains the password', async () => {
  const outs = await Promise.all(scenarios().map((s) => login(s).catch((e) => String(e))))
  for (const o of outs) assert.doesNotMatch(JSON.stringify(o), /s3cret-pw/)
})
