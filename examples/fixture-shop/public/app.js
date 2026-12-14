const id = location.pathname.split('/').pop()
const titleInput = document.getElementById('title')
const status = document.getElementById('status')

async function send(method, url, body) {
  return fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

fetch(`/api/items/${id}`)
  .then((r) => r.json())
  .then((item) => {
    titleInput.value = item.name
  })

document.getElementById('save').addEventListener('click', async () => {
  await send('PUT', `/api/items/${id}`, { title: titleInput.value })
  status.textContent = 'Saved'
})

document.getElementById('duplicate').addEventListener('click', async () => {
  await send('POST', `/api/items/${id}/duplicate`, { title: titleInput.value })
  status.textContent = 'Duplicated'
})
