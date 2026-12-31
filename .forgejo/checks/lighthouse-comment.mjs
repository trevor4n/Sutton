// Puts Lighthouse's scores on the pull request, in one comment that each new run updates. Run by
// .forgejo/workflows/checks.yml, from main's copy, after the job that measured them. The scores
// come from a job that ran the branch's own code, so nothing in them is trusted: only whole
// numbers reach the comment. Needs no packages.
import { pathToFileURL } from 'node:url'
import { isTip, postComment } from '../preview/preview.mjs'

const MARKER = '<!-- sutton-lighthouse -->' // with the author, how the script finds its own comment again
export const SCREENS = ['phone', 'desktop']
export const MINIMUM = { accessibility: 100, seo: 100, 'best-practices': 100 }

const whole = (n) => Number.isInteger(n) && n >= 0 && n <= 100

// `text` is { phone: [accessibility, search, best practices], desktop: [...] } as JSON.
// Gives a row for each screen, or none if any of it isn't what it should be.
export const readScores = (text) => {
  let scores
  try { scores = JSON.parse(text) } catch { return [] }
  const good = SCREENS.every((s) => Array.isArray(scores?.[s]) && scores[s].length === 3 && scores[s].every((n) => n === null || whole(n)))
  return good ? SCREENS.map((screen) => ({ screen, scores: scores[screen] })) : []
}

export const commentBody = ({ repoUrl, sha, run, passed, rows }) => {
  const links = `<a href="${repoUrl}/commit/${sha}">📝 <code>${sha.slice(0, 7)}</code></a> · <a href="${repoUrl}/actions/runs/${run}">🛠️ Log</a>`
  const least = Object.values(MINIMUM)
  const cell = (n, i) => (n === null ? '❌ none' : n < least[i] ? `❌ **${n}**` : n)
  const result = passed ? '✅ Lighthouse passed' : rows.length ? '❌ Lighthouse failed' : '❌ Lighthouse gave no scores'
  return [
    MARKER,
    `**${result}** · ${links}`,
    ...(rows.length ? [
      '',
      '| Screen | Accessibility | Search | Best practices |',
      '|:--|--:|--:|--:|',
      ...rows.map(({ screen, scores }) => `| ${screen[0].toUpperCase()}${screen.slice(1)} | ${scores.map(cell).join(' | ')} |`),
      '',
      'Measured without the fruit photos and the 3D monogram. Speed is left out, because it would say nothing about the live site.',
    ] : []),
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SCORES, RESULT, BRANCH, SHA, RUN, FORGE_URL, FORGE_API, FORGE_REPO, FORGE_TOKEN } = process.env
  const forge = { api: FORGE_API, repo: FORGE_REPO, token: FORGE_TOKEN }
  const post = async () => {
    if (!await isTip(SHA, BRANCH, forge)) return 'a newer push has replaced this one, so no comment'
    const body = commentBody({ repoUrl: `${FORGE_URL}/${FORGE_REPO}`, sha: SHA, run: RUN, passed: RESULT === 'success', rows: readScores(SCORES) })
    return postComment({ ...forge, sha: SHA, branch: BRANCH, body, marker: MARKER })
  }
  post().then((done) => console.log(`lighthouse comment: ${done}`))
    .catch((e) => { console.error(`lighthouse comment: ${e.message}`); process.exit(1) })
}
