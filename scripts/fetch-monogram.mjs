// Downloads the pinned trevs-monogram release (the 3D monogram, its still pictures and the
// browser tab icons) from the private Trevs-monogram repo on our own Forgejo server:
//   ./trevs-monogram/                                      published at /trevs-monogram/
//   ./favicon.ico, favicon-16x16.png, favicon-32x32.png    the tab icon, at the site root
// All of these are gitignored.
//
// Run by .forgejo/workflows/deploy.yml before it publishes, or by hand: npm run monogram. The
// version and checksum are pinned in package.json ("trevsMonogram"). Needs two environment variables:
//   FORGE_URL                      the server's https address (private network only)
//   TREVS_MONOGRAM_FORGEJO_TOKEN   a token limited to that one repo, with read access to
//                                  repositories and nothing else
// Fails if the download or checksum is wrong, so nothing is published. Without the files the game
// still works: the monogram simply doesn't appear (see script.js).
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const FORGE = (process.env.FORGE_URL ?? '').replace(/\/+$/, '')
const REPO = 'TrevorForen/Trevs-monogram'
const ASSET = 'trevs-monogram-dist.tar.gz'
const { version, sha256 } = JSON.parse(readFileSync('package.json', 'utf8')).trevsMonogram
const dest = 'trevs-monogram'
const marker = join(dest, '.version')
const ICONS = ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png']

const fail = (msg) => { console.error(`\nfetch-monogram: ${msg}\n`); process.exit(1) }

// The component styles itself with one inline <style> block. The site's Content-Security-Policy
// (netlify.toml) allows that block by the fingerprint of its text and no other inline style, so
// the two must agree or the monogram shows up unstyled. Checked on every build.
const checkStyleFingerprint = () => {
  const js = readFileSync(join(dest, 'trevs-monogram.js'), 'utf8')
  const name = js.match(/<style>\$\{(\w+)\}<\/style>/)?.[1]
  const css = name && js.match(new RegExp('\\b' + name + '=`([^`]*)`'))?.[1]
  if (css === undefined || css === null || css.includes('${')) fail("could not read the monogram's style block from trevs-monogram.js. Work out its sha256 by hand and check style-src in netlify.toml.")
  const want = `'sha256-${createHash('sha256').update(css).digest('base64')}'`
  if (!readFileSync('netlify.toml', 'utf8').includes(want)) fail(`the monogram's style block has changed. Put ${want} in style-src in netlify.toml, in place of the sha256 there.`)
}

if (existsSync(marker) && readFileSync(marker, 'utf8') === `${version} ${sha256}` && ICONS.every((f) => existsSync(f))) {
  checkStyleFingerprint()
  console.log(`fetch-monogram: trevs-monogram ${version} already in place`)
  process.exit(0)
}

if (!FORGE.startsWith('https://')) fail("FORGE_URL must be the Forgejo server's https address.")
const token = process.env.TREVS_MONOGRAM_FORGEJO_TOKEN
if (!token) fail(`no Forgejo token. Set TREVS_MONOGRAM_FORGEJO_TOKEN (read-only repository access to ${REPO}, no other repo).`)

// Never follows a redirect, so the token can't reach another address. Forgejo sends the file itself,
// and answers a missing or refused token with a redirect to its sign-in page.
let res
try {
  res = await fetch(`${FORGE}/${REPO}/releases/download/v${version}/${ASSET}`, {
    headers: { Authorization: `token ${token}` }, redirect: 'manual',
  })
} catch (e) { fail(`could not reach ${FORGE} (${e.cause?.code ?? e.name}). It is only reachable on the private network.`) }
if (res.status !== 200) fail(`Forgejo answered ${res.status} for v${version}. Check that the token can read ${REPO} and that release v${version} has ${ASSET}.`)
const bytes = Buffer.from(await res.arrayBuffer())

const got = createHash('sha256').update(bytes).digest('hex')
if (got !== sha256) fail(`checksum mismatch for v${version}.\n  expected ${sha256}\n  got      ${got}\nIf the release was rebuilt on purpose, update "trevsMonogram.sha256" in package.json.`)

const tarball = join(tmpdir(), `trevs-monogram-${version}-${process.pid}.tar.gz`)
writeFileSync(tarball, bytes)
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
try { execFileSync('tar', ['-xzf', tarball, '-C', dest]) } finally { rmSync(tarball, { force: true }) }

for (const f of ICONS) cpSync(join(dest, 'icons', f), f)
rmSync(join(dest, 'icons'), { recursive: true, force: true }) // served from the site root only
checkStyleFingerprint()
writeFileSync(marker, `${version} ${sha256}`)
console.log(`fetch-monogram: trevs-monogram ${version} downloaded and verified`)
