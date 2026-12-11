import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export class ConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ConfigError'
  }
}

const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/
const TRACKERS = ['jira', 'github', 'gitlab', 'none']
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isStr = (v) => typeof v === 'string' && v.length > 0

export function loadConfig(projectDir) {
  const file = join(projectDir, '.claude', 'investigate-bug.json')
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new ConfigError(`${file} is not valid JSON: ${e.message}`)
  }
  if (!isObj(raw)) throw new ConfigError(`${file} must contain a JSON object`)
  return { testDataPrefix: 'zz-repro-', tracker: 'none', ...raw }
}

export function validateConfig(cfg) {
  const errors = []
  if (!isObj(cfg)) return { ok: false, errors: ['config must be an object'] }

  const hasDev = isObj(cfg.dev) && cfg.dev.baseUrl !== undefined
  const hasLocal = cfg.local !== undefined

  if (!hasDev && !hasLocal) errors.push('config needs dev.baseUrl or local')

  if (hasDev) {
    const dev = cfg.dev
    let host = null
    if (!isStr(dev.baseUrl)) errors.push('dev.baseUrl must be a URL string')
    else {
      try { host = new URL(dev.baseUrl).host } catch { errors.push('dev.baseUrl is not a valid URL') }
    }
    if (!Array.isArray(dev.allowedHosts) || dev.allowedHosts.length === 0 || !dev.allowedHosts.every(isStr)) {
      errors.push('dev.allowedHosts must be a non-empty array of host names')
    } else if (host && !dev.allowedHosts.includes(host) && !dev.allowedHosts.includes(new URL(dev.baseUrl).hostname)) {
      errors.push(`dev.baseUrl host ${host} must be listed in dev.allowedHosts`)
    }
    if (dev.login !== undefined) {
      if (!isObj(dev.login)) errors.push('dev.login must be an object')
      else {
        const l = dev.login
        for (const k of ['usernameEnv', 'passwordEnv']) {
          if (!isStr(l[k]) || !ENV_NAME.test(l[k])) {
            errors.push(`dev.login.${k} must be an environment variable name (e.g. REPRO_PASSWORD), not a value`)
          }
        }
        for (const k of ['url', 'usernameSelector', 'passwordSelector', 'submitSelector', 'loggedInCheck']) {
          if (!isStr(l[k])) errors.push(`dev.login.${k} must be a non-empty string`)
        }
      }
    }
  } else if (cfg.dev !== undefined && !isObj(cfg.dev)) {
    errors.push('dev must be an object')
  }

  if (hasLocal) {
    if (!isObj(cfg.local) || !isStr(cfg.local.start) || !isStr(cfg.local.url)) {
      errors.push('local must have string fields start and url')
    }
  }

  if (cfg.testDataPrefix !== undefined && !isStr(cfg.testDataPrefix)) {
    errors.push('testDataPrefix must be a non-empty string')
  }
  if (cfg.tracker !== undefined && !TRACKERS.includes(cfg.tracker)) {
    errors.push(`tracker must be one of ${TRACKERS.join(', ')}`)
  }
  if (cfg.otherRepos !== undefined) {
    if (!Array.isArray(cfg.otherRepos) || !cfg.otherRepos.every((r) => isObj(r) && isStr(r.name) && isStr(r.path))) {
      errors.push('otherRepos must be an array of { name, path } strings')
    }
  }

  return { ok: errors.length === 0, errors }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const cfg = loadConfig(process.argv[2] ?? '.')
    if (cfg === null) {
      console.log('no .claude/investigate-bug.json found')
      process.exit(1)
    }
    const { ok, errors } = validateConfig(cfg)
    console.log(ok ? 'OK' : errors.join('\n'))
    process.exit(ok ? 0 : 1)
  } catch (e) {
    console.log(e.message)
    process.exit(1)
  }
}
