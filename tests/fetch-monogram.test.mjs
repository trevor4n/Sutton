// Runs the real download script in a folder of its own, with a stand-in for the download.
// Nothing leaves the machine. Run with: npm test
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/fetch-monogram.mjs', import.meta.url))
const hash = (data, as) => createHash('sha256').update(data).digest(as)
const STYLE = ':host{color:red}'
let cwd, sha256

beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'fetch-monogram-test-'))
    mkdirSync(join(cwd, 'dist/icons'), { recursive: true })
    for(const f of ['icons/favicon.ico', 'icons/favicon-16x16.png', 'icons/favicon-32x32.png']){ writeFileSync(join(cwd, 'dist', f), f) }
    writeFileSync(join(cwd, 'dist/trevs-monogram.js'), 'var s=`' + STYLE + '`;x.innerHTML=`<style>${s}</style>`')
    execFileSync('tar', ['-czf', join(cwd, 'release.tar.gz'), '-C', join(cwd, 'dist'), '.'])
    sha256 = hash(readFileSync(join(cwd, 'release.tar.gz')), 'hex')
    writeFileSync(join(cwd, 'fetch.mjs'), `import { readFileSync, writeFileSync } from 'node:fs'
globalThis.fetch = async (url, options) => {
  writeFileSync('request.json', JSON.stringify({ url, ...options }))
  if (process.env.STATUS === 'down') throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })
  const status = Number(process.env.STATUS)
  return new Response(status === 200 ? readFileSync('release.tar.gz') : null, { status, headers: status === 303 ? { Location: 'https://elsewhere.invalid/' } : {} })
}`)
})
afterEach(() => rmSync(cwd, { recursive: true, force: true }))

function run({ status = 200, token = 'stand-in', pin = sha256, style = STYLE, forge = 'https://forge.example/' } = {}){
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ trevsMonogram: { version: '9.8.7', sha256: pin } }))
    writeFileSync(join(cwd, 'netlify.toml'), `style-src 'self' 'sha256-${hash(style, 'base64')}'`)
    const env = { PATH: process.env.PATH, STATUS: String(status), FORGE_URL: forge, ...(token && { TREVS_MONOGRAM_FORGEJO_TOKEN: token }) }
    const { status: code, stderr } = spawnSync(process.execPath, ['--import', './fetch.mjs', script], { cwd, env, encoding: 'utf8' })
    assert.ok(!stderr.includes('stand-in'), 'the token is never printed')
    return { code, stderr }
}

test('puts the pinned release in place, and never follows a redirect with the token', () => {
    assert.deepEqual(run(), { code: 0, stderr: '' })
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'request.json'), 'utf8')), {
        url: 'https://forge.example/TrevorForen/Trevs-monogram/releases/download/v9.8.7/trevs-monogram-dist.tar.gz',
        headers: { Authorization: 'token stand-in' },
        redirect: 'manual',
    })
    assert.ok(existsSync(join(cwd, 'trevs-monogram/trevs-monogram.js')))
    assert.ok(existsSync(join(cwd, 'favicon.ico')))
    assert.ok(!existsSync(join(cwd, 'trevs-monogram/icons')))
})

for(const [when, options, message] of [
    ['the token is missing', { token: '' }, 'no Forgejo token'],
    ['the server address is not https', { forge: 'http://forge.example' }, 'FORGE_URL must be'],
    ['Forgejo sends it to the sign-in page', { status: 303 }, 'Forgejo answered 303'],
    ['the release is missing', { status: 404 }, 'Forgejo answered 404'],
    ['Forgejo is out of reach', { status: 'down' }, 'could not reach https://forge.example (ECONNREFUSED)'],
    ['the file is not the pinned one', { pin: '0'.repeat(64) }, 'checksum mismatch for v9.8.7'],
]){
    test('fails and installs nothing when ' + when, () => {
        const { code, stderr } = run(options)
        assert.equal(code, 1)
        assert.ok(stderr.includes(message), stderr)
        assert.ok(!existsSync(join(cwd, 'trevs-monogram')))
    })
}

test("fails when the security policy doesn't allow the monogram's style block", () => {
    const { code, stderr } = run({ style: 'something else' })
    assert.equal(code, 1)
    assert.ok(stderr.includes("the monogram's style block has changed"), stderr)
})
