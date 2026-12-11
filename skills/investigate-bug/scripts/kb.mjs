import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const EXPIRY_DAYS = 90
const SHA = /^[0-9a-fA-F]{4,64}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

const git = (cwd, args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const lines = (out) => out.split('\n').filter((l) => l.length > 0)
const unquote = (v) => v.replace(/^(["'])(.*)\1$/, '$2')

export function parseFeatureFile(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  if (!m) throw new Error('feature file has no front matter')
  const out = {}
  const anchors = []
  let inAnchors = false
  let current = null
  for (const raw of m[1].split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue
    if (/^\S/.test(raw) && !(inAnchors && /^-\s/.test(raw))) {
      const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(raw)
      inAnchors = kv?.[1] === 'anchors'
      current = null
      if (kv && !inAnchors) out[kv[1]] = unquote(kv[2].trim())
      continue
    }
    if (!inAnchors) continue
    const item = /^\s*-\s+(.*)$/.exec(raw)
    const body = item ? item[1] : raw.trim()
    if (item) {
      current = {}
      anchors.push(current)
    }
    const kv = /^(file|symbol):\s*(.*)$/.exec(body)
    if (kv && current) current[kv[1]] = unquote(kv[2].trim())
  }
  for (const k of ['feature', 'checkedAt', 'verifiedOn']) {
    if (!out[k]) throw new Error(`feature file is missing "${k}"`)
  }
  const valid = anchors.filter((a) => a.file)
  if (valid.length === 0) throw new Error('feature file is missing "anchors" (at least one file)')
  return { feature: out.feature, checkedAt: out.checkedAt, verifiedOn: out.verifiedOn, anchors: valid }
}

export function changedSince(repoDir, sha) {
  if (!SHA.test(sha)) throw new Error(`not a commit sha: ${sha}`)
  return lines(git(repoDir, ['diff', '--name-only', '--relative', `${sha}..HEAD`]))
}

const utcDay = (s, field) => {
  const ms = DAY.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== s) {
    throw new Error(`${field} is not a valid YYYY-MM-DD date: ${s}`)
  }
  return ms / 86400000
}

export function checkFreshness(repoDir, parsed, today) {
  const files = [...new Set(parsed.anchors.map((a) => a.file))]
  const age = utcDay(today, 'today') - utcDay(parsed.verifiedOn, 'verifiedOn')

  const gone = files.filter((f) => !existsSync(join(repoDir, f)))
  if (gone.length) return { status: 'missing', files: gone }

  let changed
  if (!SHA.test(parsed.checkedAt)) changed = files
  else {
    try {
      changed = lines(git(repoDir, ['diff', '--name-only', '--relative', `${parsed.checkedAt}..HEAD`, '--', ...files]))
    } catch {
      changed = files
    }
  }
  if (changed.length) return { status: 'changed', files: changed }

  if (age > EXPIRY_DAYS) return { status: 'expired', files: [] }
  return { status: 'fresh', files: [] }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, repoDir, arg] = process.argv.slice(2)
  try {
    if (cmd === 'check' && repoDir && arg) {
      const parsed = parseFeatureFile(readFileSync(arg, 'utf8'))
      const today = new Date().toISOString().slice(0, 10)
      console.log(JSON.stringify(checkFreshness(repoDir, parsed, today)))
    } else if (cmd === 'changed' && repoDir && arg) {
      const files = changedSince(repoDir, arg)
      if (files.length) console.log(files.join('\n'))
    } else {
      console.log('usage: kb.mjs check <repoDir> <featureFile> | kb.mjs changed <repoDir> <sha>')
      process.exit(2)
    }
  } catch (e) {
    console.log(e.message)
    process.exit(1)
  }
}
