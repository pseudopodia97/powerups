import { createServer as createHttpServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const publicDir = new URL('./public/', import.meta.url)
const page = (name) => readFileSync(new URL(name, publicDir), 'utf8')

export function createServer() {
  const items = new Map([
    [1, { id: 1, name: 'Walnut desk lamp' }],
    [2, { id: 2, name: 'Linen tote bag' }],
    [3, { id: 3, name: 'Ceramic pour-over set' }],
  ])
  let nextId = 4
  const sessions = new Set()

  const send = (res, status, body, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type })
    res.end(type === 'application/json' ? JSON.stringify(body) : body)
  }
  const readBody = async (req) => {
    let text = ''
    for await (const chunk of req) text += chunk
    return text
  }
  const parseJson = async (req) => {
    try {
      return JSON.parse((await readBody(req)) || '{}')
    } catch {
      return {}
    }
  }
  const authed = (req) => {
    const cookie = /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.cookie ?? '')
    return Boolean(cookie) && sessions.has(cookie[1])
  }

  return createHttpServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost')

    if (req.method === 'GET' && pathname === '/login') return send(res, 200, page('login.html'), 'text/html')
    if (req.method === 'GET' && pathname === '/app.js') return send(res, 200, page('app.js'), 'text/javascript')

    if (req.method === 'POST' && pathname === '/login') {
      const form = new URLSearchParams(await readBody(req))
      const password = process.env.FIXTURE_PASSWORD
      if (form.get('username') !== 'tester' || !password || form.get('password') !== password) {
        return send(res, 401, 'Wrong username or password', 'text/plain')
      }
      const token = randomBytes(16).toString('hex')
      sessions.add(token)
      res.writeHead(302, { location: '/items/1', 'set-cookie': `session=${token}; HttpOnly; Path=/; SameSite=Lax` })
      return res.end()
    }

    if (!authed(req)) {
      if (pathname.startsWith('/api/')) return send(res, 401, { error: 'login required' })
      res.writeHead(302, { location: '/login' })
      return res.end()
    }

    const match = /^\/(?:api\/)?items\/(\d+)(\/duplicate)?$/.exec(pathname)
    if (!match) return send(res, 404, { error: 'not found' })
    const item = items.get(Number(match[1]))
    if (!item) return send(res, 404, { error: 'item not found' })
    const isApi = pathname.startsWith('/api/')

    if (req.method === 'GET' && !isApi) return send(res, 200, page('item.html'), 'text/html')
    if (req.method === 'GET') return send(res, 200, item)

    if (isApi && req.method === 'PUT' && !match[2]) {
      const { name } = await parseJson(req)
      if (!name) return send(res, 400, { error: 'name is required' })
      item.name = name
      return send(res, 200, item)
    }

    if (isApi && req.method === 'POST' && match[2]) {
      const { name } = await parseJson(req)
      if (!name) return send(res, 400, { error: 'name is required' })
      const copy = { id: nextId++, name }
      items.set(copy.id, copy)
      return send(res, 201, copy)
    }

    return send(res, 405, { error: 'method not allowed' })
  })
}

export function start(port = Number(process.env.PORT ?? 4310)) {
  return new Promise((resolve) => {
    const server = createServer()
    server.listen(port, 'localhost', () => resolve(server))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await start()
  console.log(`fixture-shop listening on http://localhost:${server.address().port}`)
}
