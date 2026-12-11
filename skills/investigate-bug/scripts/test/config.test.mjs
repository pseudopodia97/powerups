import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig, validateConfig } from '../config.mjs'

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
