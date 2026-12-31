// Runs the photo function with a stand-in for Unsplash. Nothing leaves the machine and no key is
// needed. Run with: npm test
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import photos from '../functions/token-hider/token-hider.mjs'

const KEY = 'not-a-real-key'
const real = { fetch: globalThis.fetch, log: console.log }
let asked, logged

beforeEach(() => {
    asked = []
    logged = []
    process.env.UNSPLASH_URL = 'https://unsplash.example/collections'
    process.env.UNSPLASH_TOKEN = KEY
    console.log = (...words) => logged.push(words.join(' '))
})
afterEach(() => {
    globalThis.fetch = real.fetch
    console.log = real.log
    assert.ok(!logged.join('\n').includes(KEY), 'the key is never logged')
})

// Asks the function for photos while Unsplash gives this answer
async function ask(answer, search = '?collectionId=9660118'){
    globalThis.fetch = async (url, options) => { asked.push({ url: String(url), headers: options.headers }); return answer() }
    const response = await photos(new Request('https://sutton.example/.netlify/functions/token-hider' + search))
    const text = await response.text()
    assert.ok(!text.includes(KEY), 'the key is never sent on')
    return { status: response.status, headers: response.headers, body: JSON.parse(text) }
}

const photo = { id: 'x', urls: { thumb: 'https://images.example/1', raw: 'big' }, links: { html: 'https://unsplash.example/1', self: 'api' }, user: { name: 'Ann', email: 'private' } }
const trimmed = { urls: { thumb: 'https://images.example/1' }, links: { html: 'https://unsplash.example/1' }, user: { name: 'Ann' } }
const isError = ({ status, headers, body }, expected) => {
    assert.equal(status, expected)
    assert.equal(body.status, expected)
    assert.equal(headers.get('netlify-cdn-cache-control'), null, 'a failure is never kept for the next visitor')
}

test('sends the three fields the game uses, and lets Netlify keep them', async () => {
    const { status, headers, body } = await ask(() => Response.json([photo, photo]))
    assert.equal(status, 200)
    assert.deepEqual(body, [trimmed, trimmed])
    assert.match(headers.get('netlify-cdn-cache-control'), /durable, max-age=3600/)
    assert.equal(headers.get('netlify-vary'), 'query=collectionId')
})

test('the key goes in a header, never in the address', async () => {
    await ask(() => Response.json([photo]))
    assert.equal(asked[0].url, 'https://unsplash.example/collections/9660118/photos?per_page=30&page=1')
    assert.equal(asked[0].headers.Authorization, 'Client-ID ' + KEY)
})

test('any other collection is refused without asking Unsplash', async () => {
    isError(await ask(() => Response.json([photo]), '?collectionId=1'), 400)
    assert.equal(asked.length, 0)
})

test('a wrong or missing key and a used-up limit are passed on as errors', async () => {
    // Unsplash answers 401 to a bad key, and 403 once the hour's requests are used up
    for(const status of [401, 403, 500]){ isError(await ask(() => new Response('Rate Limit Exceeded', { status })), status) }
})

test('no answer, or one that is not a list of photos, gives a 502', async () => {
    isError(await ask(() => { throw new Error('unreachable') }), 502)
    isError(await ask(() => new Response('<html>')), 502)
    isError(await ask(() => Response.json({ errors: ['no'] })), 502)
    isError(await ask(() => Response.json([{ id: 'no urls' }])), 502)
})

test('the saved photo list can stand in for the function', () => {
    const saved = JSON.parse(readFileSync(new URL('../fallback-photos.json', import.meta.url), 'utf8'))
    assert.ok(saved.length >= 16, 'enough for the largest grid')
    for(const one of saved){
        assert.match(one.urls.thumb, /^https:\/\/images\.unsplash\.com\//)
        assert.match(one.links.html, /^https:\/\/unsplash\.com\//)
        assert.ok(one.user.name)
    }
})
