import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../server.mjs'

test('a logged-in user can read an item', async (t) => {
  process.env.FIXTURE_PASSWORD = 'test-only-password'
  const server = await start(0)
  t.after(() => server.close())
  const base = `http://localhost:${server.address().port}`

  const login = await fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'tester', password: 'test-only-password' }),
  })
  assert.equal(login.status, 302)
  const cookie = login.headers.get('set-cookie').split(';')[0]

  const res = await fetch(`${base}/api/items/1`, { headers: { cookie } })
  assert.equal(res.status, 200)
  assert.equal((await res.json()).id, 1)

  const anon = await fetch(`${base}/api/items/1`)
  assert.equal(anon.status, 401)
})
