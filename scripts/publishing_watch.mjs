/**
 * Says when the public site has stopped updating.
 * It reads the finished runs of the publishing job on main. When they keep failing it opens one issue and assigns the
 * owner, so GitHub sends its usual message. When publishing works again it says so there and closes the issue.
 * Try it without writing anything: node scripts/publishing_watch.mjs --dry [--at 2026-12-22T20:00:00Z]
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const JOB_FILE = 'pages-web-deploy.yml';
export const TITLE = 'The public site has stopped updating';
const MARK = '<!-- publishing-watch -->', BOT = 'github-actions[bot]';
const FAILED = new Set(['failure', 'timed_out', 'startup_failure']);
/** One failure can pass by itself. Nobody is told unless the next run fails too, or no other run follows for this long. */
const PATIENCE = 40 * 60_000;

/** Runs that were cancelled or skipped say nothing about the site. Runs of a pull request never publish. */
export function judge(runs, now, repo) {
  const counted = runs
    .filter(run => run.event !== 'pull_request' && run.head_repository?.full_name === repo && Date.parse(run.updated_at) <= now && (FAILED.has(run.conclusion) || run.conclusion === 'success'))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const good = counted.findIndex(run => run.conclusion === 'success'), failed = good < 0 ? counted : counted.slice(0, good), lastGood = counted[good] ?? null;
  const stuck = failed.length > 1 || (failed.length === 1 && now - Date.parse(failed[0].updated_at) >= PATIENCE);
  return { state: !counted.length ? 'unknown' : !failed.length ? 'working' : stuck ? 'stuck' : 'unsure', lastGood, newest: failed[0] ?? null, first: failed.at(-1) ?? null, count: failed.length };
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Muscat', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const when = text => `${clock.format(new Date(text))} Muscat`;
export function span(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000)), hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}
/** Text from a commit or a log, made harmless: no mention, no link, no markup. */
const plain = (text, most) => String(text ?? '').replace(/[`@<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

/** The few lines of a long log that name the reason. */
export function tellingLines(log, most = 5) {
  const found = [];
  for (const raw of String(log ?? '').split('\n')) {
    const line = plain(raw.replace(/^\S+Z /, '').replace(/\u001b\[[\d;]*m/g, ''), 200);
    if (/^"?[A-Z][A-Z\d_]{8,}:\S|^not ok \d|\b\w*Error: |^npm error (?!A complete log|code|path|command)/.test(line) && !found.includes(line)) found.push(line);
  }
  return found.slice(-most);
}

export function report({ lastGood, first, newest, count }, { step = null, lines = [] } = {}) {
  return [
    MARK,
    lastGood ? `The site last updated on **${when(lastGood.updated_at)}**. Visitors still see that version, and new data is not reaching it.` : 'None of the last 100 runs published the site.',
    '',
    `- **Failed runs since then:** ${count}`,
    `- **First failure:** ${when(first.updated_at)}, [run](${first.html_url}), at commit ${first.head_sha.slice(0, 7)} \`${plain(first.head_commit?.message?.split('\n')[0], 100) || 'no title'}\``,
    `- **Newest failure:** ${when(newest.updated_at)}, [run](${newest.html_url})`,
    ...(step ? [`- **It stops at:** ${plain(step, 100)}`] : []),
    ...(lines.length ? ['', 'What the log says:', '```', ...lines, '```'] : []),
    '',
    'This issue closes by itself when the site updates again.',
  ].join('\n');
}

/** Looks once. `github` is a small wrapper around the GitHub API, so tests can hand in their own. */
export async function watch({ github, repo, now, dry = false, say = console.log }) {
  const verdict = judge(github.runs(), now, repo), open = github.issues().find(issue => !issue.pull_request && issue.user?.login === BOT && issue.body?.startsWith(MARK));
  say(`Publishing: ${verdict.state}${verdict.count ? `, ${verdict.count} failed in a row` : ''}${open ? `. Issue ${open.number} is open` : ''}`);
  if (verdict.state === 'stuck' && !open) {
    const body = report(verdict, github.reason(verdict.newest.id));
    if (dry) say(body); else say('Opened issue ' + github.open({ title: TITLE, body, assignees: [repo.split('/')[0]] }));
    return 'opened';
  }
  if (verdict.state === 'working' && open) {
    const body = `The site updates again. The last time was ${when(verdict.lastGood.updated_at)}. This issue was open for ${span(now - Date.parse(open.created_at))}.`;
    if (dry) say(body); else { github.comment(open.number, body); github.close(open.number); say('Closed issue ' + open.number); }
    return 'closed';
  }
  return 'nothing';
}

function onGitHub(repo) {
  const call = (path, method = 'GET', body) => {
    const text = execFileSync('gh', ['api', `repos/${repo}/${path}`, '-X', method, ...(body ? ['--input', '-'] : [])], { encoding: 'utf8', input: body ? JSON.stringify(body) : undefined, maxBuffer: 64 * 1024 * 1024 });
    return path.endsWith('/logs') ? text : JSON.parse(text);
  };
  return {
    runs: () => call(`actions/workflows/${JOB_FILE}/runs?branch=main&status=completed&per_page=100`).workflow_runs,
    issues: () => call(`issues?state=open&creator=${encodeURIComponent(BOT)}&per_page=100`),
    /** The reason is a help, not a must: without it the owner still hears that the site is stuck. */
    reason(run) {
      try {
        const job = call(`actions/runs/${run}/jobs`).jobs.find(item => FAILED.has(item.conclusion));
        let lines = []; try { lines = tellingLines(call(`actions/jobs/${job.id}/logs`)); } catch { /* the log may be gone */ }
        return { step: job.steps?.find(item => item.conclusion === 'failure')?.name ?? job.name, lines };
      } catch { return {}; }
    },
    open: issue => call('issues', 'POST', issue).html_url,
    comment: (number, body) => call(`issues/${number}/comments`, 'POST', { body }),
    close: number => call(`issues/${number}`, 'PATCH', { state: 'closed', state_reason: 'completed' }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = process.env.GITHUB_REPOSITORY, at = process.argv.indexOf('--at');
  if (!repo) throw new Error('Set GITHUB_REPOSITORY to owner/name');
  await watch({ github: onGitHub(repo), repo, now: at > 0 ? Date.parse(process.argv[at + 1]) : Date.now(), dry: process.argv.includes('--dry') });
}
