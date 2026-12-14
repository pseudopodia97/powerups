import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig, validateConfig, allowedHosts, ConfigError } from '../config.mjs'

const LOGIN_KEYS = ['url', 'usernameEnv', 'passwordEnv', 'usernameSelector', 'passwordSelector', 'submitSelector', 'loggedInCheck']
const DEV_KEYS = ['baseUrl', 'allowedHosts']

function hosted(overrides = {}) {
  const cfg = {
    dev: {
      baseUrl: 'https://dev.example.com',
      allowedHosts: ['dev.example.com', 'api.dev.example.com'],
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
    testDataPrefix: 'zz-repro-',
    tracker: 'none',
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (LOGIN_KEYS.includes(k)) cfg.dev.login[k] = v
    else if (DEV_KEYS.includes(k)) cfg.dev[k] = v
    else cfg[k] = v
  }
  return cfg
}

const emptyTmpDir = () => mkdtempSync(join(tmpdir(), 'ib-config-'))

test('valid hosted-only config', () => assert.deepEqual(validateConfig(hosted()), { ok: true, errors: [] }))
test('valid local-only config', () => assert.equal(validateConfig({ local: { start: 'npm run dev', url: 'http://localhost:3000' }, testDataPrefix: 'zz-repro-', tracker: 'none' }).ok, true))
test('neither hosted nor local is invalid', () => assert.match(validateConfig({ tracker: 'none' }).errors[0], /dev\.baseUrl or local/))
test('baseUrl host must be in allowedHosts', () => assert.match(validateConfig(hosted({ allowedHosts: ['other.example.com'] })).errors.join(), /dev\.example\.com.*allowedHosts/))
test('login env fields must be variable names, not values', () => assert.match(validateConfig(hosted({ passwordEnv: 'hunter2 pass' })).errors.join(), /passwordEnv must be an environment variable name/))
test('the error never echoes the rejected passwordEnv value', () => assert.doesNotMatch(validateConfig(hosted({ passwordEnv: 'hunter2 pass' })).errors.join(), /hunter2/))
test('tracker must be one of jira, github, gitlab, none', () => assert.equal(validateConfig(hosted({ tracker: 'linear' })).ok, false))
test('missing file returns null', () => assert.equal(loadConfig(emptyTmpDir()), null))

test('invalid JSON error does not echo file contents', () => {
  const dir = emptyTmpDir()
  mkdirSync(join(dir, '.claude'))
  writeFileSync(join(dir, '.claude', 'investigate-bug.json'), '{"dev": {"login": {"passwordEnv": hunter2}}}')
  assert.throws(() => loadConfig(dir), (e) => e instanceof ConfigError && !/hunter2/.test(e.message) && /is not valid JSON/.test(e.message))
})
test('dev without baseUrl is an error', () => assert.match(validateConfig({ dev: { allowedHosts: ['a.com'] }, local: { start: 'x', url: 'http://localhost:3000' } }).errors.join(), /dev\.baseUrl is required when dev is set/))
test('baseUrl must be http(s)', () => assert.match(validateConfig(hosted({ baseUrl: 'javascript:x' })).errors.join(), /dev\.baseUrl must be an http\(s\) URL/))
test('local.url must be http(s)', () => assert.match(validateConfig({ local: { start: 'x', url: 'javascript:x' } }).errors.join(), /local\.url must be an http\(s\) URL/))
test('allowedHosts is dev.allowedHosts plus the host of local.url', () => {
  assert.deepEqual(allowedHosts({ dev: { allowedHosts: ['dev.example.com'] }, local: { start: 'x', url: 'http://localhost:3000' } }), ['dev.example.com', 'localhost:3000', 'localhost'])
  assert.deepEqual(allowedHosts({ local: { start: 'x', url: 'http://127.0.0.1:8080/app' } }), ['127.0.0.1:8080', '127.0.0.1'])
  assert.deepEqual(allowedHosts({ dev: { allowedHosts: ['a.test'] } }), ['a.test'])
})
