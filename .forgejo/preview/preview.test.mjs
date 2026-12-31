// Nothing leaves the machine. Run with: npm test, in this folder
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { aliasFor, branchAt, commentBody, isTip, postComment, previewUrl } from './preview.mjs'

describe('preview address', () => {
  test('turns a branch name into a valid Netlify alias', () => {
    assert.equal(aliasFor('whole-covers'), 'whole-covers')
    assert.equal(aliasFor('renovate/Minor_and patch--updates'), 'renovate-minor-and-patch-updates')
    assert.equal(aliasFor('$(x)`;"'), 'x')
    assert.equal(aliasFor(`${'a'.repeat(36)}-${'b'.repeat(9)}`), 'a'.repeat(36))
    assert.equal(previewUrl('whole-covers'), 'https://whole-covers--trevor4n-sutton.netlify.app/')
  })
})

describe('pull request comment', () => {
  const pull = { number: 7, head: { ref: 'topic', sha: 'old', repo: { full_name: 'Someone/Sutton' } } }
  const run = async (pulls, comments) => {
    const sent = []
    const fetch = async (url, { method, body }) => {
      if (method !== 'GET') sent.push([method, url, JSON.parse(body).body])
      const data = url.includes('/pulls?') ? (url.endsWith('page=1') ? pulls : []) : comments
      return { ok: true, json: async () => data }
    }
    await postComment({ api: 'api', repo: 'Someone/sutton', token: 't', sha: 'abc', branch: 'topic', body: 'new', fetch })
    return sent
  }
  const repoUrl = 'https://forge.example/Someone/sutton'
  const preview = { url: previewUrl('topic'), commit: 'abcdef1234', time: '2026-12-28T22:25:00Z', run: 41 }
  const old = commentBody({ repoUrl, preview })

  test('adds one when there is none', async () => {
    assert.deepEqual(await run([pull], []), [['POST', 'api/repos/Someone/sutton/issues/7/comments', 'new']])
  })

  test('finds the pull request by commit first, whatever its branch is called', async () => {
    const agit = { number: 8, head: { ref: 'trevorforen/other', sha: 'abc', repo: { full_name: 'Someone/Sutton' } } }
    assert.equal((await run([pull, agit], []))[0][1], 'api/repos/Someone/sutton/issues/8/comments')
  })

  test('finds the pushed branch that holds a commit, but never main', async () => {
    const pages = [[{ name: 'main', commit: { id: 'abc' } }], [{ name: 'topic', commit: { id: 'abc' } }], []]
    const fetch = async (url) => ({ ok: true, json: async () => pages[Number(url.match(/page=(\d+)/)[1]) - 1] })
    assert.equal(await branchAt('abc', { fetch }), 'topic')
    pages[1] = []
    assert.equal(await branchAt('abc', { fetch }), undefined)
  })

  test('updates its own, and never one that somebody else wrote', async () => {
    const theirs = { id: 1, user: { login: 'someone' }, body: old }
    const mine = { id: 2, user: { login: 'forgejo-actions' }, body: old }
    assert.deepEqual(await run([pull], [theirs, mine]), [['PATCH', 'api/repos/Someone/sutton/issues/comments/2', 'new']])
    assert.equal((await run([pull], [theirs]))[0][0], 'POST')
  })

  test('does nothing without a pull request, or for one from a fork', async () => {
    assert.deepEqual(await run([], []), [])
    assert.deepEqual(await run([{ ...pull, head: { ref: 'topic', sha: 'old', repo: { full_name: 'Other/sutton' } } }], []), [])
  })

  test('links the preview, the commit, the build log and the deploy page', () => {
    assert.match(old, /<a href="https:\/\/forge\.example\/Someone\/sutton\/commit\/abcdef1234">📝 <code>abcdef1<\/code><\/a> · Dec 28, 3:25\sPM/)
    assert.ok(old.includes('https://topic--trevor4n-sutton.netlify.app/preview-qr.svg'))
    assert.ok(old.includes('<a href="https://forge.example/Someone/sutton/actions/runs/41">🛠️ Build log</a>'))
    assert.ok(commentBody({ repoUrl, preview: { ...preview, deployPage: 'https://app.example/1' } }).includes('<a href="https://app.example/1">🌐 Netlify deploy page</a>'))
    assert.ok(!old.includes('failed'))
    for (const line of old.split('\n').slice(3)) assert.ok((line.match(/<a /g)?.length ?? 0) < 2) // one link a line
  })

  test('says when the latest push failed, and that the preview is older', () => {
    const body = commentBody({ repoUrl, preview, failed: { commit: '9999999aaa', run: 42 } })
    assert.match(body, /^> \[!CAUTION\]\n> \*\*🚨 Latest push failed: this preview is out of date\*\*<br><br>\n> .*commit\/9999999aaa.*\n> .*actions\/runs\/42/m)
    assert.ok(body.includes('Open the older preview'))
    assert.ok(body.includes('commit/abcdef1234'))
    assert.ok(!body.includes('preview-qr.svg'))
  })

  test('a failed first push has no preview or QR code to show', () => {
    const body = commentBody({ repoUrl, failed: { commit: '9999999aaa', run: 42 } })
    assert.ok(body.includes('🚨 Latest push failed**'))
    assert.doesNotMatch(body, /<img|the older preview|this preview|undefined/)
  })

  test('a failed push that a newer one has replaced is spotted', async () => {
    const fetch = async (url) => ({ ok: true, json: async () => (url.endsWith('page=1') ? [{ name: 'topic', commit: { id: 'new' } }] : []) })
    assert.equal(await isTip('new', 'topic', { fetch }), true)
    assert.equal(await isTip('old', 'topic', { fetch }), false)
  })
})
