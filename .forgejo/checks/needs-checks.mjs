// Decides whether a push needs the browser check and Lighthouse. Run by the short first job of
// .forgejo/workflows/test-game.yml, which skips the slow jobs if this says "no".
//
// It looks at everything the branch changes compared with main, not only at the latest push.
// Otherwise a failed check could be hidden by pushing a small text change after it.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Files that can't change what visitors load or what the checks do. A file that isn't listed here
// gets checked, so a new kind of file is never missed.
const HARMLESS = [
  /^\.forgejo\/(workflows|preview)\//,
  /^[^/]+\.md$/,
  /^(docs|tests|tools\/netlify)\//, // tests: deploy.yml runs them on every push
  /^(\.gitignore|\.env_sample|renovate\.json)$/,
]

export const needsChecks = (files) => files.some((file) => !HARMLESS.some((re) => re.test(file)))

// Every file that differs between HEAD and the point where it left main. A moved file counts
// under its old name too.
export const changedFiles = (cwd) => execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', 'origin/main...HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  .split('\0').filter(Boolean)

// 'yes' or 'no'. Only a push can be let off, and only if it's clear what changed.
export const decide = ({ event, cwd }) => {
  if (event !== 'push') return { run: 'yes', why: 'started by the schedule or by hand' }
  try {
    const files = changedFiles(cwd)
    const first = files.find((file) => needsChecks([file]))
    if (first) return { run: 'yes', why: `this branch changes ${first}` }
    if (!files.length) return { run: 'yes', why: 'no difference from main was found' }
    return { run: 'no', why: `nothing that visitors load or that the checks use has changed (${files.length} other files)` }
  } catch (e) {
    return { run: 'yes', why: `could not tell what changed: ${e.message.split('\n')[0]}` }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { run, why } = decide({ event: process.env.GITHUB_EVENT_NAME })
  console.log(`Run the slow check: ${run}. Reason: ${why}`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\n`)
}
