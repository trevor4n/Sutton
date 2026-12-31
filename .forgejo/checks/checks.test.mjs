// Tests the scripts around the checks. Needs no packages. Run with: npm test, in this folder
import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { commentBody, readScores } from './lighthouse-comment.mjs'
import { decide, needsChecks } from './needs-checks.mjs'
import { siteHeaders } from './serve.mjs'

describe('whether a push needs the slow checks', () => {
  let cwd
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe' })
  const commit = (file, text = file) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true })
    writeFileSync(join(cwd, file), text)
    git('add', '-A')
    git('commit', '-qm', file)
  }
  const push = (event = 'push') => decide({ event, cwd }).run

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'needs-checks-'))
    git('init', '-q', '-b', 'main')
    commit('script.js', 'one\n')
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    git('checkout', '-qb', 'work')
  })
  afterEach(() => rmSync(cwd, { recursive: true, force: true }))

  test('the game, its function and the checks do, and so does a new kind of file', () => {
    for (const file of ['script.js', 'index.html', 'style.css', 'package.json', 'netlify.toml', 'fallback-photos.json', 'functions/token-hider/token-hider.mjs',
      'scripts/fetch-monogram.mjs', '.forgejo/checks/game.e2e.mjs', '.nvmrc', 'something-new.js']) assert.ok(needsChecks(['README.md', file]), file)
  })

  test('documents, workflows and unit tests do not', () => {
    assert.equal(needsChecks(['README.md', 'docs/phone.jpg', 'tests/analytics.test.mjs', '.forgejo/workflows/deploy.yml', '.forgejo/preview/qr.mjs', 'tools/netlify/package.json']), false)
  })

  test('a text-only push after a change to the game is still checked', () => {
    commit('README.md')
    assert.equal(push(), 'no')
    commit('script.js', 'broken\n')
    commit('README.md', 'more')
    assert.equal(push(), 'yes')
  })

  test("the schedule and the button always run it, and so does a push it can't judge", () => {
    assert.equal(push(), 'yes') // nothing differs from main
    commit('README.md')
    for (const event of ['schedule', 'workflow_dispatch']) assert.equal(push(event), 'yes')
    git('update-ref', '-d', 'refs/remotes/origin/main')
    assert.equal(push(), 'yes')
  })
})

describe('the scores on the pull request', () => {
  const about = { repoUrl: 'https://forge.example/Someone/sutton', sha: 'abcdef1234', run: 4 }

  test('one row a screen, with a score that is too low marked', () => {
    const body = commentBody({ ...about, passed: false, rows: readScores('{"phone":[98,100,100],"desktop":[100,100,null]}') })
    assert.match(body, /❌ Lighthouse failed/)
    assert.match(body, /\| Phone \| ❌ \*\*98\*\* \| 100 \| 100 \|/)
    assert.match(body, /\| Desktop \| 100 \| 100 \| ❌ none \|/)
  })

  test('nothing but whole numbers from the branch gets through', () => {
    for (const text of ['', 'null', '[]', '{"phone":[1,2,3]}', '{"phone":["<img>",1,1],"desktop":[1,1,1]}', '{"phone":[101,1,1],"desktop":[1,1,1]}', '{"phone":[1,1,1,1],"desktop":[1,1,1]}']) {
      assert.deepEqual(readScores(text), [], text)
    }
    assert.ok(!commentBody({ ...about, passed: true, rows: readScores('{"phone":[1,1,1],"desktop":[1,1,1],"@someone":"<img>"}') }).includes('someone"'))
    assert.match(commentBody({ ...about, passed: false, rows: [] }), /gave no scores/)
  })
})

test("the check's server sends the site's real security headers", () => {
  const headers = siteHeaders(readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(headers), ['Content-Security-Policy', 'X-Content-Type-Options'])
  assert.match(headers['Content-Security-Policy'], /^default-src 'self'; script-src .*frame-ancestors 'none'$/)
})
