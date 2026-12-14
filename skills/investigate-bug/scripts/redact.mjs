import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MASK = '[redacted]'
const MAX_BODY = 20000
const HEADER_NAMES = new Set(['authorization', 'cookie', 'set-cookie', 'x-api-key', 'proxy-authorization'])
const HEADER_PATTERN = /token|secret|session|key|auth|credential|cookie/i
const BODY_KEY_PATTERN = /token|secret|password|session|key|auth|credential|cookie/i
const QUERY_KEY_PATTERN = /token|key|secret|password|session|sig|code/i
const URL_HEADERS = new Set(['location', 'referer', 'origin', 'content-location'])
const JWT = /eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g
const SCHEME_VALUE = /\b([Bb]earer|Basic)\s+\S+/g

const redactText = (s) => (typeof s === 'string' ? s.replace(SCHEME_VALUE, `$1 ${MASK}`) : s)

function redactHeaders(headers) {
  if (!headers || typeof headers !== 'object') return headers
  const out = {}
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase()
    if (HEADER_NAMES.has(lower) || HEADER_PATTERN.test(name)) out[name] = MASK
    else if (URL_HEADERS.has(lower) && typeof value === 'string') out[name] = redactUrl(value)
    else out[name] = redactText(value)
  }
  return out
}

function redactJsonValue(v) {
  if (Array.isArray(v)) return v.map(redactJsonValue)
  if (v !== null && typeof v === 'object') {
    const out = {}
    for (const [k, val] of Object.entries(v)) out[k] = BODY_KEY_PATTERN.test(k) ? MASK : redactJsonValue(val)
    return out
  }
  return redactText(v)
}

function maskParams(params, pattern = QUERY_KEY_PATTERN) {
  let changed = false
  for (const name of new Set(params.keys())) {
    if (pattern.test(name)) {
      params.set(name, MASK)
      changed = true
    }
  }
  return changed
}

function redactUrl(url) {
  if (typeof url !== 'string') return url
  try {
    const absolute = /^[a-z][a-z0-9+.-]*:/i.test(url)
    const u = new URL(url, 'http://redact.invalid')
    let changed = maskParams(u.searchParams)
    if (u.hash.includes('=')) {
      const frag = new URLSearchParams(u.hash.slice(1))
      if (maskParams(frag)) {
        u.hash = frag.toString()
        changed = true
      }
    }
    if (u.username || u.password) {
      u.username = ''
      u.password = ''
      changed = true
    }
    // Rebuilding a URL normalises it (adds a trailing slash, lowercases the host), so only do it when
    // something was masked or stripped; otherwise the capture keeps the exact value the browser saw.
    if (!changed) return url
    return absolute ? u.toString() : u.pathname + u.search + u.hash
  } catch {
    return url
  }
}

function redactBody(body) {
  if (typeof body !== 'string') return body
  let text
  try {
    text = JSON.stringify(redactJsonValue(JSON.parse(body)))
  } catch {
    text = redactText(body)
    if (text.includes('=')) {
      const form = new URLSearchParams(text)
      if (maskParams(form, BODY_KEY_PATTERN)) text = form.toString()
    }
  }
  text = text.replace(JWT, MASK)
  if (text.length > MAX_BODY) text = `${text.slice(0, MAX_BODY)}[truncated ${text.length - MAX_BODY} bytes]`
  return text
}

export function redactCapture(c) {
  const out = { ...c, url: redactUrl(c.url) }
  if (c.requestHeaders !== undefined) out.requestHeaders = redactHeaders(c.requestHeaders)
  if (c.responseHeaders !== undefined) out.responseHeaders = redactHeaders(c.responseHeaders)
  if (c.requestBody !== undefined) out.requestBody = redactBody(c.requestBody)
  if (c.responseBody !== undefined) out.responseBody = redactBody(c.responseBody)
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    let captures
    try {
      captures = JSON.parse(readFileSync(0, 'utf8'))
    } catch {
      throw new Error('input is not valid JSON')
    }
    if (!Array.isArray(captures)) throw new Error('input must be a JSON array of captures')
    process.stdout.write(JSON.stringify(captures.map(redactCapture), null, 2) + '\n')
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
