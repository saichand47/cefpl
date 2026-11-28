// data.gov.in relay for the FeedSight daily price job (runs in Vercel bom1, Mumbai).
//
// Why: api.data.gov.in refuses TCP connections from GitHub-hosted runners
// (Microsoft/US IP ranges) — verified 2026-11-28 — while it answers from Indian
// IPs, including this function's AWS Mumbai egress. The FeedSight GitHub Action
// therefore calls this relay instead of data.gov.in directly.
//
// Locked down:
//   - requires `Authorization: Bearer <FEEDSIGHT_RELAY_TOKEN>` (constant-time check)
//   - GET only; ONE resource (the historical daily-prices dataset); only the
//     query parameters the fetcher uses, each validated
//   - the data.gov.in API key (DATAGOV_API_KEY) is added here and never leaves
//     Vercel; it is never logged
//   - responses are never cached
// Status codes pass through unchanged (including 429 + Retry-After), so the
// fetcher's retry/backoff logic keeps working.
import { timingSafeEqual } from 'node:crypto';

const RESOURCE = '35985678-0d79-46b4-9ed6-6f13308a1d24';
const UPSTREAM = `https://api.data.gov.in/resource/${RESOURCE}`;
const USER_AGENT = 'FeedSight/1.0 (+https://cefpl.in)';

const PARAMS = {
  format: (v) => v === 'json',
  limit: (v) => /^\d{1,4}$/.test(v) && Number(v) >= 1 && Number(v) <= 1000,
  offset: (v) => /^\d{1,7}$/.test(v),
  'filters[Arrival_Date]': (v) => /^\d{2}\/\d{2}\/\d{4}$/.test(v),
  'filters[Commodity]': (v) => v === 'Maize' || v === 'Soyabean',
};

function authorized(header) {
  const token = process.env.FEEDSIGHT_RELAY_TOKEN || '';
  const m = /^Bearer (.+)$/.exec(header || '');
  if (token.length < 32 || !m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method not allowed' });
  }
  if (!authorized(req.headers.authorization)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const key = process.env.DATAGOV_API_KEY;
  if (!key) return res.status(500).json({ error: 'relay not configured' });

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query || {})) {
    if (k === 'path') continue;
    const check = PARAMS[k];
    if (!check || typeof v !== 'string' || !check(v)) {
      return res.status(400).json({ error: `parameter not allowed: ${k}` });
    }
    qs.set(k, v);
  }
  if (!qs.has('filters[Arrival_Date]') || !qs.has('filters[Commodity]')) {
    return res.status(400).json({ error: 'filters[Arrival_Date] and filters[Commodity] are required' });
  }
  qs.set('api-key', key);

  try {
    const r = await fetch(`${UPSTREAM}?${qs}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(80000),
    });
    const body = await r.text();
    const retryAfter = r.headers.get('retry-after');
    if (retryAfter) res.setHeader('Retry-After', retryAfter);
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    return res.status(r.status).send(body);
  } catch (err) {
    // never include the upstream URL: it carries the API key
    console.error(`[datagov relay] upstream failed: ${err?.name || 'Error'}`);
    return res.status(502).json({ error: 'upstream unavailable' });
  }
}
