// The preview link and QR code that Forgejo posts on each pull request.
//
//   node .forgejo/preview/preview.mjs alias      print the Netlify alias for $BRANCH
//   node .forgejo/preview/preview.mjs files      add the QR code (drawn by qr.mjs) and the build's
//                                       commit and time to the site's folder, to be published with it
//   node .forgejo/preview/preview.mjs comment    add or update the comment on the open pull request for the
//                                       commit $SHA. Without $BRANCH, it finds the branch itself
//   node .forgejo/preview/preview.mjs failed     say on that comment that the push of $SHA failed
//
// Run by .forgejo/workflows/deploy.yml after a preview is published, and by
// preview-comment.yml when a pull request is opened or updated. The QR code is a file on the preview
// itself, so the comment only links to it. Its address never changes, so neither does the code.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SITE = 'trevor4n-sutton'
const DEPLOYS = `https://app.netlify.com/projects/${SITE}/deploys`
const MARKER = '<!-- sutton-preview -->' // with the author, how the script finds its own comment again
export const BOT = 'forgejo-actions' // who Forgejo says wrote a comment made with the workflow's own token
const QR_FILE = 'preview-qr.svg'
const INFO_FILE = 'preview.json' // { commit, time, run }

// Netlify aliases must be a valid subdomain label: lowercase letters, digits and hyphens.
export const aliasFor = (branch) => branch.toLowerCase()
  .replace(/[^a-z0-9-]+/g, '-').replace(/-{2,}/g, '-')
  .replace(/^-|-$/g, '').slice(0, 37).replace(/-$/, '')

export const previewUrl = (branch) => `https://${aliasFor(branch)}--${SITE}.netlify.app/`

const when = (time) => new Date(time).toLocaleString('en-US', {
  timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
})

const GAP = '<br><br>\n'
const link = (url, text) => `<a href="${url}">${text}</a>`

// One table row, as short as the code: the code on the left, the details beside it. Each link
// has its own line with a blank one between, so they are easy to hit.
// After a failed push, a red warning box with no QR code, so the old preview can't pass for new.
// `preview` is what is up now: { url, commit, time, run, deployPage }, or nothing.
// `failed` is a newer push that didn't make it: { commit, run }.
export const commentBody = ({ repoUrl, preview, failed }) => {
  const commit = (sha) => link(`${repoUrl}/commit/${sha}`, `📝 <code>${sha.slice(0, 7)}</code>`)
  const log = (run) => link(`${repoUrl}/actions/runs/${run}`, '🛠️ Build log')
  const details = preview && [
    `<strong>${link(preview.url, failed ? 'Open the older preview' : '⚡ Open the preview')}</strong>`,
    `${commit(preview.commit)} · ${when(preview.time)}`,
    preview.run && log(preview.run),
    preview.deployPage ? link(preview.deployPage, '🌐 Netlify deploy page') : link(DEPLOYS, '🌐 Netlify deploys'),
  ].filter(Boolean).join(GAP)

  if (failed) {
    return [
      MARKER,
      '> [!CAUTION]',
      `> **🚨 Latest push failed${preview ? ': this preview is out of date' : ''}**${GAP}> ${commit(failed.commit)}${GAP}> ${log(failed.run)}`,
      ...(details ? ['', details] : []),
    ].join('\n')
  }
  const code = link(preview.url, `<img src="${preview.url}${QR_FILE}" alt="QR code for the preview">`)
  return [MARKER, '<table><tr>', `<td>${code}</td>`, `<td>${details}</td>`, '</tr></table>'].join('\n')
}

export const client = ({ api, repo, token, fetch = globalThis.fetch }) => {
  const call = async (path, method = 'GET', data) => {
    const res = await fetch(`${api}/repos/${repo}${path}`, {
      method,
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    })
    if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`)
    return res.json()
  }
  const all = async (path) => {
    const items = []
    for (let page = 1; ; page++) {
      const more = await call(`${path}${path.includes('?') ? '&' : '?'}limit=50&page=${page}`)
      if (!more.length) return items
      items.push(...more)
    }
  }
  return { call, all }
}

// The pushed branch that holds this commit, other than main, which has no preview.
export const branchAt = async (sha, options) => (
  (await client(options).all('/branches')).find((b) => b.name !== 'main' && b.commit.id === sha)?.name
)

// Whether the commit is still the newest on its branch.
export const isTip = async (sha, branch, options) => (
  (await client(options).all('/branches')).some((b) => b.name === branch && b.commit.id === sha)
)

// Adds the comment to the open pull request for this commit, or updates the one already there.
// A pull request made with "git push origin HEAD:refs/for/main" isn't tied to the pushed
// branch, so the commit is what matches them. The branch name is the fallback.
// `marker` is what the comment's text starts with, so each kind of comment is kept apart.
export const postComment = async ({ sha, branch, body, marker = MARKER, ...options }) => {
  const { call, all } = client(options)
  const pulls = await all('/pulls?state=open')
  const pull = pulls.find((p) => p.head.sha === sha)
    ?? pulls.find((p) => p.head.ref === branch && p.head.repo?.full_name.toLowerCase() === options.repo.toLowerCase())
  if (!pull) return 'no open pull request for this commit, so no comment'
  const mine = (await call(`/issues/${pull.number}/comments`)).find((c) => c.user?.login === BOT && c.body.startsWith(marker))
  if (mine) await call(`/issues/comments/${mine.id}`, 'PATCH', { body })
  else await call(`/issues/${pull.number}/comments`, 'POST', { body })
  return `${mine ? 'updated' : 'added'} the comment on pull request ${pull.number}`
}

// What the preview says about itself, or nothing if there is no preview yet.
const published = async (url) => {
  const res = await fetch(url + INFO_FILE)
  return res.ok && res.headers.get('content-type')?.includes('json') ? res.json() : undefined
}

const main = async (command) => {
  const { SHA, RUN, DEPLOY_JSON, FORGE_URL, FORGE_API, FORGE_REPO, FORGE_TOKEN } = process.env
  const forge = { api: FORGE_API, repo: FORGE_REPO, token: FORGE_TOKEN }
  const repoUrl = `${FORGE_URL}/${FORGE_REPO}`
  const branch = process.env.BRANCH || (command === 'comment' && await branchAt(SHA, forge))
  if (!branch) {
    if (command === 'comment') return console.log('preview: no pushed branch has this commit, so there is no preview')
    throw new Error('BRANCH is not set')
  }
  const url = previewUrl(branch)

  if (command === 'alias') return console.log(aliasFor(branch))

  if (command === 'files') {
    const { qrSvg } = await import('./qr.mjs') // here, so the other commands need no packages
    writeFileSync(QR_FILE, qrSvg(url))
    writeFileSync(INFO_FILE, JSON.stringify({ commit: SHA, time: new Date().toISOString(), run: RUN }))
    return console.log(`preview: added ${QR_FILE} and ${INFO_FILE} for ${url}`)
  }

  if (command === 'comment') {
    const info = await published(url)
    if (info?.commit !== SHA) return console.log('preview: this commit is not published yet. The deploy adds the comment when it finishes.')
    const deployPage = DEPLOY_JSON && JSON.parse(readFileSync(DEPLOY_JSON, 'utf8')).logs
    const body = commentBody({ repoUrl, preview: { ...info, url, deployPage } })
    return console.log(`preview: ${await postComment({ ...forge, sha: SHA, branch, body })}`)
  }

  if (command === 'failed') {
    if (!await isTip(SHA, branch, forge)) return console.log('preview: a newer push has replaced this one, so no comment')
    const info = await published(url)
    const body = commentBody({ repoUrl, preview: info && { ...info, url }, failed: { commit: SHA, run: RUN } })
    return console.log(`preview: ${await postComment({ ...forge, sha: SHA, branch, body })}`)
  }

  throw new Error(`unknown command: ${command}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch((e) => { console.error(`preview: ${e.message}`); process.exit(1) })
}
