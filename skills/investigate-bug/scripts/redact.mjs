import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MASK = '[redacted]'
const MAX_BODY = 20000
const HEADER_NAMES = new Set(['authorization', 'cookie', 'set-cookie', 'x-api-key', 'proxy-authorization'])
const HEADER_PATTERN = /token|secret|session/i
const BODY_KEY_PATTERN = /token|secret|password|session/i
const QUERY_KEY_PATTERN = /token|key|secret|password|session|sig/i
const JWT = /eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g

function redactHeaders(headers) {
  if (!headers || typeof headers !== 'object') return headers
  const out = {}
  for (const [name, value] of Object.entries(headers)) {
    out[name] = HEADER_NAMES.has(name.toLowerCase()) || HEADER_PATTERN.test(name) ? MASK : value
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
  return v
}

function redactUrl(url) {
  if (typeof url !== 'string') return url
  try {
    const absolute = /^[a-z][a-z0-9+.-]*:/i.test(url)
    const u = new URL(url, 'http://redact.invalid')
    for (const name of new Set(u.searchParams.keys())) {
      if (QUERY_KEY_PATTERN.test(name)) u.searchParams.set(name, MASK)
    }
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
    text = body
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
    const captures = JSON.parse(readFileSync(0, 'utf8'))
    if (!Array.isArray(captures)) throw new Error('input must be a JSON array of captures')
    process.stdout.write(JSON.stringify(captures.map(redactCapture), null, 2) + '\n')
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
