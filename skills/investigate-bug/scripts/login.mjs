import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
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
    super(`error at ${name}`)
  }
}

export async function login({ config, env, statePath, chromium }) {
  const dev = config.dev
  const l = dev.login
  const username = env[l.usernameEnv]
  if (!username) return fail(`environment variable ${l.usernameEnv} is not set`)
  const password = env[l.passwordEnv]
  if (!password) return fail(`environment variable ${l.passwordEnv} is not set`)

  // The browser must not inherit the credentials.
  const childEnv = { ...process.env, ...env }
  delete childEnv[l.usernameEnv]
  delete childEnv[l.passwordEnv]

  const tmpPath = `${statePath}.tmp`
  let browser
  try {
    await step('prepare', () => {
      rmSync(statePath, { force: true })
      rmSync(tmpPath, { force: true })
      mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 })
      chmodSync(dirname(statePath), 0o700)
    })
    browser = await step('launch', () => chromium.launch({ env: childEnv }))
    const context = await step('launch', () => browser.newContext())
    const page = await step('launch', () => context.newPage())
    await step('goto', () => page.goto(l.url))

    // Check where we really landed (redirects) before typing any credential.
    let loginUrl
    try {
      loginUrl = new URL(page.url())
    } catch {
      return fail('error at goto')
    }
    if (!hostAllowed(loginUrl, dev.allowedHosts)) {
      return fail(`login page host ${loginUrl.host} is not in dev.allowedHosts`)
    }

    await step('fill username', () => page.fill(l.usernameSelector, username))
    await step('fill password', () => page.fill(l.passwordSelector, password))
    await step('submit', () => page.click(l.submitSelector))
    await step('wait', () => page.waitForURL((u) => u.href !== loginUrl.href, { timeout: WAIT_MS }))

    let finalUrl
    try {
      finalUrl = new URL(page.url())
    } catch {
      return fail('error at wait')
    }
    if (!hostAllowed(finalUrl, dev.allowedHosts)) {
      return fail(`login ended on ${finalUrl.host}, which is not in dev.allowedHosts`)
    }
    const check = l.loggedInCheck
    const p = finalUrl.pathname
    const base = check.endsWith('/') ? check : `${check}/`
    if (!(p === check || p.startsWith(base))) {
      return fail(`login did not reach ${check}`)
    }

    const leaked = await step('save', async () => {
      writeFileSync(tmpPath, '', { mode: 0o600 })
      await context.storageState({ path: tmpPath })
      chmodSync(tmpPath, 0o600)
      const saved = readFileSync(tmpPath, 'utf8')
      if (saved.includes(password) || saved.includes(encodeURIComponent(password))) {
        rmSync(tmpPath, { force: true })
        return true
      }
      renameSync(tmpPath, statePath)
      return false
    })
    if (leaked) return fail('login page stored the password in browser storage; session not saved')
    return { ok: true }
  } catch (e) {
    try {
      rmSync(tmpPath, { force: true })
    } catch {}
    return fail(e instanceof StepError ? e.message : 'unexpected error')
  } finally {
    try {
      await browser?.close()
    } catch {}
  }
}

async function main() {
  const out = (reason) => {
    console.log(`login failed: ${reason}`)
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

  const statePath = join(process.argv[2] ?? '.', '.claude', 'investigations', '.session', 'state.json')
  const r = await login({ config, env: process.env, statePath, chromium })
  if (!r.ok) out(r.reason)
  console.log('logged in')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
