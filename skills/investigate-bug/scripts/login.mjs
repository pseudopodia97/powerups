import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig, validateConfig } from './config.mjs'

const WAIT_MS = 30000
const fail = (reason) => ({ ok: false, reason })

const hostAllowed = (url, allowed) => allowed.includes(url.host) || allowed.includes(url.hostname)

// Never let a library error message through: it may echo a filled value.
async function step(name, fn) {
  try {
    return await fn()
  } catch {
    throw new StepError(name)
  }
}
class StepError extends Error {
  constructor(name) {
    super(`login failed at ${name}`)
  }
}

export async function login({ config, env, statePath, chromium }) {
  const dev = config.dev
  const l = dev.login
  const username = env[l.usernameEnv]
  if (!username) return fail(`environment variable ${l.usernameEnv} is not set`)
  const password = env[l.passwordEnv]
  if (!password) return fail(`environment variable ${l.passwordEnv} is not set`)

  let loginUrl
  try {
    loginUrl = new URL(l.url)
  } catch {
    return fail('invalid config')
  }
  if (!hostAllowed(loginUrl, dev.allowedHosts)) {
    return fail(`login page host ${loginUrl.host} is not in dev.allowedHosts`)
  }

  let browser
  try {
    browser = await step('launch', () => chromium.launch())
    const context = await step('launch', () => browser.newContext())
    const page = await step('launch', () => context.newPage())
    await step('goto', () => page.goto(l.url))
    await step('fill username', () => page.fill(l.usernameSelector, username))
    await step('fill password', () => page.fill(l.passwordSelector, password))
    await step('submit', () => page.click(l.submitSelector))
    await step('wait', () => page.waitForURL((u) => u.href !== loginUrl.href, { timeout: WAIT_MS }))

    let finalUrl
    try {
      finalUrl = new URL(page.url())
    } catch {
      return fail('login failed at wait')
    }
    if (!hostAllowed(finalUrl, dev.allowedHosts)) {
      return fail(`login ended on ${finalUrl.hostname}, which is not in dev.allowedHosts`)
    }
    if (!finalUrl.pathname.startsWith(l.loggedInCheck)) {
      return fail(`login did not reach ${l.loggedInCheck}`)
    }

    await step('save', async () => {
      mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 })
      await context.storageState({ path: statePath })
      chmodSync(statePath, 0o600)
    })
    return { ok: true }
  } catch (e) {
    return fail(e instanceof StepError ? e.message : 'login failed')
  } finally {
    try {
      await browser?.close()
    } catch {}
  }
}

async function main() {
  const out = (reason) => {
    console.log(/^login failed/.test(reason) ? reason : `login failed: ${reason}`)
    process.exit(1)
  }
  let config
  try {
    config = loadConfig(process.argv[2] ?? '.')
  } catch {
    out('invalid config')
  }
  if (!config) out('no .claude/investigate-bug.json found')
  if (!validateConfig(config).ok || !config.dev?.login) out('invalid config')

  let chromium
  try {
    const req = createRequire(join(homedir(), '.claude', 'tools', 'investigate-bug', 'node_modules', 'x.js'))
    ;({ chromium } = req('playwright'))
  } catch {
    out('playwright is not installed; run setup')
  }

  // Outside the project so a session file can never be committed.
  const key = createHash('sha1').update(resolve(process.argv[2] ?? '.')).digest('hex').slice(0, 12)
  const statePath = join(homedir(), '.claude', 'tools', 'investigate-bug', 'state', `${key}.json`)
  const r = await login({ config, env: process.env, statePath, chromium })
  if (!r.ok) out(r.reason)
  console.log('logged in')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
