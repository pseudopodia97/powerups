import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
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

function fake({ finalUrl = 'https://dev.example.com/dashboard', gotoUrl = 'https://dev.example.com/login', failFill = false, leak = false, leakText, closed = [], fills = [], launchArgs = [] } = {}) {
  return {
    async launch(opts) {
      launchArgs.push(opts)
      return {
        async newContext() {
          let cur = 'about:blank'
          let filled = ''
          return {
            async newPage() {
              return {
                async goto() {
                  cur = gotoUrl
                },
                async fill(sel, value) {
                  fills.push(sel)
                  filled += value
                  if (failFill) throw new Error(`Timeout filling ${sel} with "${value}"`)
                },
                async click() {
                  cur = finalUrl
                },
                async waitForURL(pred) {
                  if (!pred(new URL(cur))) throw new Error('timeout')
                },
                url: () => cur,
              }
            },
            async storageState({ path }) {
              writeFileSync(path, leakText ? leakText(filled) : leak ? JSON.stringify({ v: filled }) : '{}')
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
  assert.deepEqual(r, { ok: false, reason: 'error at fill username' })
})
test('no result or thrown error ever contains the password', async () => {
  const outs = await Promise.all(scenarios().map((s) => login(s).catch((e) => String(e))))
  for (const o of outs) assert.doesNotMatch(JSON.stringify(o), /s3cret-pw/)
})
test('goto redirecting to a disallowed host fails before anything is typed', async () => {
  const fills = []
  const p = statePath + '.r'
  const r = await login({ config: cfg(), env: creds(), statePath: p, chromium: fake({ gotoUrl: 'https://sso.example.org/auth', fills }) })
  assert.deepEqual(r, { ok: false, reason: 'login page host sso.example.org is not in dev.allowedHosts' })
  assert.equal(fills.length, 0)
})
test('login page with a returnUrl query works; baseline is the post-goto URL', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath: statePath + '.q', chromium: fake({ gotoUrl: 'https://dev.example.com/login?returnUrl=%2F' }) })
  assert.deepEqual(r, { ok: true })
})
test('state containing the password is deleted and refused', async () => {
  const p = statePath + '.leak'
  const r = await login({ config: cfg(), env: creds(), statePath: p, chromium: fake({ leak: true }) })
  assert.deepEqual(r, { ok: false, reason: 'login page stored the password in browser storage; session not saved' })
  assert.equal(existsSync(p), false)
  assert.equal(existsSync(p + '.tmp'), false)
})
test('loggedInCheck matches on a path-segment boundary', async () => {
  const run = (finalUrl, n) => login({ config: cfg(), env: creds(), statePath: statePath + n, chromium: fake({ finalUrl }) })
  assert.equal((await run('https://dev.example.com/dashboard/x', '.s1')).ok, true)
  assert.equal((await run('https://dev.example.com/dashboard-old', '.s2')).ok, false)
})
test('browser launches without the credential variables', async () => {
  const launchArgs = []
  process.env.REPRO_PASSWORD = PW
  process.env.REPRO_USERNAME = 'tester'
  await login({ config: cfg(), env: { ...process.env }, statePath: statePath + '.e', chromium: fake({ launchArgs }) })
  delete process.env.REPRO_PASSWORD
  delete process.env.REPRO_USERNAME
  assert.equal(launchArgs[0].env.REPRO_PASSWORD, undefined)
  assert.equal(launchArgs[0].env.REPRO_USERNAME, undefined)
})
test('a previous state file is removed at the start of an attempt', async () => {
  const p = statePath + '.old'
  await login({ config: cfg(), env: creds(), statePath: p, chromium: fake() })
  assert.equal(existsSync(p), true)
  await login({ config: cfg(), env: creds(), statePath: p, chromium: fake({ finalUrl: 'https://dev.example.com/nope' }) })
  assert.equal(existsSync(p), false)
})

const PW2 = 'pa"ss\\wd'
for (const [name, leakText] of [
  ['JSON-escaped', (f) => JSON.stringify({ v: f })],
  ['double JSON-escaped', (f) => JSON.stringify({ v: JSON.stringify({ x: f }) })],
]) {
  test(`state holding the password ${name} is refused`, async () => {
    const p = statePath + '.esc' + name.length
    const env = { REPRO_USERNAME: 'tester', REPRO_PASSWORD: PW2 }
    const r = await login({ config: cfg(), env, statePath: p, chromium: fake({ leakText }) })
    assert.deepEqual(r, { ok: false, reason: 'login page stored the password in browser storage; session not saved' })
    assert.equal(existsSync(p), false)
  })
}

test('the host of local.url counts as allowed', async () => {
  const config = cfg()
  config.local = { start: 'node server.mjs', url: 'http://localhost:4310' }
  config.dev.login.url = 'http://localhost:4310/login'
  const r = await login({ config, env: creds(), statePath: statePath + '.local', chromium: fake({ gotoUrl: 'http://localhost:4310/login', finalUrl: 'http://localhost:4310/dashboard' }) })
  assert.deepEqual(r, { ok: true })
})

const gitRepo = (ignore) => {
  const dir = mkdtempSync(join(tmpdir(), 'login-repo-'))
  execFileSync('git', ['init', '-q'], { cwd: dir })
  if (ignore) writeFileSync(join(dir, '.gitignore'), '.claude/investigations/\n')
  return dir
}
const sessionPath = (dir) => join(dir, '.claude', 'investigations', '.session', 'state.json')

test('refuses to save the session when .claude/investigations/ is not git-ignored', async () => {
  const dir = gitRepo(false)
  const launchArgs = []
  const r = await login({ config: cfg(), env: creds(), statePath: sessionPath(dir), projectDir: dir, chromium: fake({ launchArgs }) })
  assert.deepEqual(r, { ok: false, reason: '.claude/investigations/ is not git-ignored' })
  assert.equal(existsSync(join(dir, '.claude')), false)
  assert.equal(launchArgs.length, 0)
})
test('saves the session when .claude/investigations/ is git-ignored', async () => {
  const dir = gitRepo(true)
  const r = await login({ config: cfg(), env: creds(), statePath: sessionPath(dir), projectDir: dir, chromium: fake() })
  assert.deepEqual(r, { ok: true })
  assert.equal(existsSync(sessionPath(dir)), true)
})
test('saves the session when the project is not a git repo', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'login-norepo-'))
  mkdirSync(join(dir, 'x'))
  const r = await login({ config: cfg(), env: creds(), statePath: sessionPath(dir), projectDir: dir, chromium: fake() })
  assert.deepEqual(r, { ok: true })
})
