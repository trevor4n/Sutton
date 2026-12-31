// Serves the site from this folder the way Netlify does, for the browser check and Lighthouse:
// the same security headers (read from netlify.toml) and the real photo function. The function
// asks a stand-in for Unsplash, on the same server, so no key is needed and nothing reaches them.
//
//   node serve.mjs [port]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { extname, normalize } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const HOST = '127.0.0.1'
const SITE = fileURLToPath(new URL('../../', import.meta.url))
const TYPES = {
  '.html': 'text/html; charset=UTF-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain',
}

// The [headers.values] block of netlify.toml: one `Name = "value"` a line
export const siteHeaders = (toml) => Object.fromEntries(
  [...toml.split('[headers.values]')[1].matchAll(/^\s*([\w-]+)\s*=\s*"(.*)"\s*$/gm)].map(([, name, value]) => [name, value]))

// What Unsplash would send: the saved list, padded with a field the function has to leave out
const unsplash = (photos) => photos.map((photo) => ({ ...photo, id: 'stand-in', user: { ...photo.user, id: 'stand-in' } }))

// `shown` serves the page already faded in. Chrome doesn't count a page that fades in from nothing
// as painted, and Lighthouse then gives no scores at all.
export const serve = async (port, { shown = false } = {}) => {
  const headers = siteHeaders(readFileSync(`${SITE}netlify.toml`, 'utf8'))
  process.env.UNSPLASH_URL = `http://${HOST}:${port}/stand-in-unsplash/`
  process.env.UNSPLASH_TOKEN = 'not-a-real-key'
  const { default: photos } = await import('../../functions/token-hider/token-hider.mjs')

  const answer = async (url) => {
    if (url.pathname === '/.netlify/functions/token-hider') {
      const res = await photos(new Request(url))
      return [res.status, Object.fromEntries(res.headers), await res.text()]
    }
    if (url.pathname === '/stand-in-unsplash/9660118/photos') {
      return [200, { 'Content-Type': 'application/json' }, JSON.stringify(unsplash(JSON.parse(await readFile(`${SITE}fallback-photos.json`, 'utf8'))))]
    }
    const path = normalize(decodeURIComponent(url.pathname)).replace(/\/$/, '/index.html')
    if (path.includes('/.')) return [404, headers, 'Not found'] // never published
    try {
      let body = await readFile(SITE + path)
      if (shown && path === '/index.html') body = String(body).replace('<body>', '<body class="ready">')
      return [200, { ...headers, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }, body]
    } catch { return [404, headers, 'Not found'] }
  }
  const server = createServer(async (req, res) => {
    const [status, head, body] = await answer(new URL(req.url, `http://${HOST}:${port}`)).catch((e) => [500, {}, e.message])
    res.writeHead(status, head).end(body)
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, HOST, resolve) })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 8000)
  await serve(port)
  console.log(`http://${HOST}:${port}`)
}
