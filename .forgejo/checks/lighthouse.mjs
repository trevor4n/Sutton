// Runs Google's Lighthouse on the game, as a phone and as a desktop. In this folder:
//
//   npm ci --ignore-scripts && npm run lighthouse
//
// Fails if accessibility, search or best-practices scores drop below MINIMUM. Speed isn't measured:
// everything from other sites is left out, the fruit photos too, and the page is served already
// faded in (see serve.mjs), so a number would say nothing about the live site. Needs Chrome;
// CHROME_PATH says where it is if Lighthouse can't find it.
import { execFile } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { MINIMUM, SCREENS } from './lighthouse-comment.mjs'
import { HOST, serve } from './serve.mjs'

const PORT = 4184
const server = await serve(PORT, { shown: true })
const out = mkdtempSync(join(tmpdir(), 'lighthouse-'))
const failures = []
const scores = {}

for (const screen of SCREENS) {
  const file = join(out, `${screen}.json`)
  await promisify(execFile)(fileURLToPath(new URL('node_modules/.bin/lighthouse', import.meta.url)), [`http://${HOST}:${PORT}/`,
    '--quiet', '--output=json', `--output-path=${file}`,
    '--only-categories=accessibility,best-practices,seo',
    '--skip-audits=errors-in-console', // Chrome logs one for each photo blocked below. The browser check covers real ones
    ...(screen === 'desktop' ? ['--preset=desktop'] : []),
    // Chrome can reach this server and nothing else
    `--chrome-flags=--headless=new --no-sandbox --disable-3d-apis --host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE ${HOST}"`,
  ], { timeout: 120000 }).catch((e) => console.log(e.stderr || e.message)) // the report says what went wrong
  let report
  try { report = JSON.parse(readFileSync(file, 'utf8')) } catch { report = { runtimeError: { message: 'no report' } } }
  const { runtimeError, categories, audits } = report
  if (runtimeError) { scores[screen] = [null, null, null]; failures.push(`${screen}: ${runtimeError.message}`); continue }
  const score = (id) => (categories[id].score === null ? null : Math.round(categories[id].score * 100))
  scores[screen] = Object.keys(MINIMUM).map(score)
  console.log(`${screen}  accessibility ${score('accessibility')}, search ${score('seo')}, best practices ${score('best-practices')}`)
  for (const [id, least] of Object.entries(MINIMUM)) {
    const why = categories[id].auditRefs.filter(({ id: a, weight }) => weight && audits[a].score !== null && audits[a].score < 1).map(({ id: a }) => audits[a].title)
    if (why.length) console.log(`    ${id} points lost: ${why.join('; ')}`)
    if (score(id) < least) failures.push(`${screen}: ${id} is ${score(id) ?? 'missing'}, below ${least}`)
  }
}

server.close()
rmSync(out, { recursive: true, force: true })
// On Forgejo, hand the scores to the job that comments on the pull request
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scores=${JSON.stringify(scores)}\n`)
if (failures.length) {
  console.error(`\nFailed:\n${failures.map((f) => `  ${f}`).join('\n')}`)
  process.exit(1)
}
console.log('\nPassed')
