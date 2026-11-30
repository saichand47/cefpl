// Agriculture Ministry crop-situation report list, relayed for the FeedSight weekly job
// (runs in Vercel bom1, Mumbai).
//
// Why: agriwelfare.gov.in answers 403 to GitHub-hosted runners (verified 2026-11-30), like
// data.gov.in (see datagov.js). FeedSight's collect_factors.py `sowing` lists the Crop Weather
// Watch Group "Crop Situation" reports through this relay; the PDFs themselves are fetched
// from Google Cloud Storage via the signed links in the list.
//
// Locked down like datagov.js:
//   - requires `Authorization: Bearer <FEEDSIGHT_RELAY_TOKEN>` (constant-time check)
//   - GET only; ONE upstream: the public document list, document type 3 (crop situation)
//   - only paging parameters, each validated; responses are never cached
import { timingSafeEqual } from 'node:crypto';

const UPSTREAM = 'https://agriwelfare.gov.in/api/v1/documents/';
const USER_AGENT = 'FeedSight/1.0 (+https://cefpl.in)';

const PARAMS = {
  order: (v) => v === 'latest' || v === 'oldest',
  page_size: (v) => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 50,
  page: (v) => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 40,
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
  const qs = new URLSearchParams({ 1: '1', type: '3' });
  for (const [k, v] of Object.entries(req.query || {})) {
    const check = PARAMS[k];
    if (!check || typeof v !== 'string' || !check(v)) {
      return res.status(400).json({ error: `parameter not allowed: ${k}` });
    }
    qs.set(k, v);
  }
  try {
    const r = await fetch(`${UPSTREAM}?${qs}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(50000),
    });
    const body = await r.text();
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    return res.status(r.status).send(body);
  } catch (err) {
    console.error(`[agrireports relay] upstream failed: ${err?.name || 'Error'}`);
    return res.status(502).json({ error: 'upstream unavailable' });
  }
}
