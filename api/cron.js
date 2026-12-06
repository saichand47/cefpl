// Scheduler for the EggSight and FeedSight GitHub Actions jobs — run by Vercel Cron.
//
// Why (review 2026-12-01): GitHub starts scheduled workflows hours late. On 30 Nov and 1 Dec the
// FeedSight price job started 11-12 h after its schedule and the monitor 13 h after, and the
// weekly FeedSight live tests, which the price job starts on Tuesdays (India), risked slipping into
// Wednesday. Vercel Cron runs on time, so it starts the jobs through GitHub's workflow_dispatch API.
// The GitHub schedules stay as a fallback: each workflow's first job skips a scheduled run when a
// run already succeeded recently.
//
// It also does the Supabase keep-alive (one read of public.keepalive(), formerly the
// api/keepalive.js cron) on every run, so no separate keep-alive cron is needed. The FeedSight
// monitor checks Supabase directly (since 2026-12-03), not through api/keepalive.js.
//
// Runs (vercel.json "crons", one entry per schedule; the x-vercel-cron-schedule header says which).
// On the Hobby plan Vercel starts each cron some time within its hour, so times are "from":
//   morning      20 4 * * *   (09:50 IST)  FeedSight daily prices, EggSight data collection
//   boards_early 0 12 * * *   (17:30 IST)  FeedSight same-day state-board prices (MSAMB, KRAMA)
//   evening      50 14 * * *  (20:20 IST)  EggSight data collection, FeedSight monitor
//   boards_late  0 15 * * *   (20:30 IST)  FeedSight same-day state-board prices, second pass
//
// Security: starting jobs needs CRON_SECRET (Vercel sends `Authorization: Bearer <CRON_SECRET>`
// with every cron call) and GITHUB_DISPATCH_TOKEN (fine-grained token, Actions: read and write,
// on saichand47/FeedSight and saichand47/EggSight only). Without them, or for any other caller,
// it only does the keep-alive. Secrets are never logged or returned. The token's expiry date
// (from GitHub's response header) is logged, as an error from 14 days before it (review 2026-12-06).
import { timingSafeEqual } from 'node:crypto';

const SLOTS = {
  '20 4 * * *': 'morning', '0 12 * * *': 'boards_early', '50 14 * * *': 'evening', '0 15 * * *': 'boards_late',
};
const JOBS = {
  morning: [['saichand47/FeedSight', 'daily-prices.yml'], ['saichand47/EggSight', 'daily-collect.yml']],
  boards_early: [['saichand47/FeedSight', 'state-mandi-prices.yml']],
  evening: [['saichand47/EggSight', 'daily-collect.yml'], ['saichand47/FeedSight', 'monitor.yml']],
  boards_late: [['saichand47/FeedSight', 'state-mandi-prices.yml']],
};

function authorized(header) {
  const secret = process.env.CRON_SECRET || '';
  if (secret.length < 16 || !header) return false;
  const a = Buffer.from(String(header));
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function keepalive() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return { ok: false, error: 'supabase env vars missing' };
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/keepalive`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20000),
    });
    return { ok: r.ok, status: r.status };
  } catch (err) {
    return { ok: false, error: err?.name || 'Error' };
  }
}

async function dispatch(repo, workflow, token) {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'cefpl-cron',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(20000),
    });
    // GitHub names the token's expiry date in this header (absent if the token never expires).
    const tokenExpires = r.headers.get('github-authentication-token-expiration');
    return { repo, workflow, status: r.status, ...(tokenExpires ? { tokenExpires } : {}) };  // 204 = started
  } catch (err) {
    return { repo, workflow, status: 0, error: err?.name || 'Error' };
  }
}

// Whole days until a date such as "2026-12-31 05:30:00 UTC"; null if it cannot be read.
function daysUntil(stamp) {
  let t = Date.parse(stamp);
  if (!Number.isFinite(t)) t = Date.parse(String(stamp).replace(/ UTC$/, 'Z').replace(' ', 'T'));
  return Number.isFinite(t) ? Math.floor((t - Date.now()) / 86400000) : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const ka = await keepalive();
  if (!authorized(req.headers.authorization)) {
    return res.status(ka.ok ? 200 : 502).json({ keepalive: ka, dispatched: [] });
  }
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) {
    console.error('[cron] GITHUB_DISPATCH_TOKEN is not set; nothing started');
    return res.status(500).json({ keepalive: ka, error: 'dispatch not configured' });
  }
  const slot = SLOTS[req.headers['x-vercel-cron-schedule']] || String(req.query.slot || '');
  if (!JOBS[slot]) return res.status(400).json({ keepalive: ka, error: 'unknown slot' });
  const results = await Promise.all(JOBS[slot].map(([repo, wf]) => dispatch(repo, wf, token)));
  const ok = ka.ok && results.every((x) => x.status === 204);
  const expires = results.find((x) => x.tokenExpires)?.tokenExpires;
  const line = `[cron] ${slot}: keepalive ${ka.ok ? 'ok' : 'FAILED'}; ${results.map((x) => `${x.repo}/${x.workflow} ${x.status}`).join(', ')}${expires ? `; dispatch token expires ${expires}` : ''}`;
  // Failures are logged as errors: Vercel keeps those for days, ordinary logs for an hour
  // (Hobby), so a failed start would otherwise leave no trace by the time anyone looks.
  if (ok) console.log(line);
  else console.error(line);
  if (results.some((x) => x.status === 401)) {
    console.error('[cron] GitHub refused GITHUB_DISPATCH_TOKEN (401): it has expired or been revoked. Make a new one and set it in Vercel; until then the jobs run on GitHub\'s late schedules.');
  }
  const left = expires ? daysUntil(expires) : null;
  if (left !== null && left <= 14) {
    console.error(`[cron] GITHUB_DISPATCH_TOKEN expires in ${left} day(s) (${expires}). Regenerate it on GitHub and update it in Vercel before then.`);
  }
  return res.status(ok ? 200 : 502).json({ slot, keepalive: ka, dispatched: results });
}
