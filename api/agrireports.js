// Agriculture Ministry crop-situation report list, relayed for the FeedSight weekly job
// (runs in Vercel bom1, Mumbai).
//
// Why: agriwelfare.gov.in answers 403 to GitHub-hosted runners (verified 2026-11-30), like
// data.gov.in (see datagov.js). FeedSight's collect_factors.py `sowing` lists the Crop Weather
// Watch Group "Crop Situation" reports through this relay. The PDFs themselves come from Google
// Cloud Storage, which runners can reach. Until early Dec 2026 the list carried signed storage
// links; it now carries site paths (/public/...pdf), which the site answers with a redirect to
// a signed link. `?file=<path>` asks the site for that redirect and returns the link as {url}.
//
// Locked down like datagov.js:
//   - requires `Authorization: Bearer <FEEDSIGHT_RELAY_TOKEN>` (constant-time check)
//   - GET only; upstreams: the public document list (document type 3, crop situation) and,
//     for `file`, the site's own /public/ report paths
//   - only paging parameters, each validated, or `file` alone: a /public/ path to a pdf, xls or
//     doc file, and only a link into the ministry's storage bucket is returned (the file itself
//     never passes through here)
//   - responses are never cached
import { timingSafeEqual } from 'node:crypto';

const UPSTREAM = 'https://agriwelfare.gov.in/api/v1/documents/';
const SITE = 'https://agriwelfare.gov.in';
const USER_AGENT = 'FeedSight/1.0 (+https://cefpl.in)';

// Report paths as the list gives them (all 293 on 6 Dec 2026 matched), e.g.
// /public/Documents/CWWGDATA/Crops_%289%29_1.pdf. A segment cannot start with a dot, and
// encoded dots are refused, so a path cannot climb out of /public/.
const FILE_RE = /^\/public(\/[A-Za-z0-9_%-][A-Za-z0-9_.%-]{0,149}){1,8}$/;
const FILE_EXT = /\.(pdf|xlsx?|docx?)$/i;

function validFile(v) {
  return typeof v === 'string' && v.length <= 300 && FILE_RE.test(v) && FILE_EXT.test(v) && !/%2e/i.test(v);
}

// The signed storage link the site redirects a report path to, or null.
async function downloadLink(file) {
  const u = new URL(file, SITE);
  if (u.origin !== SITE || !u.pathname.startsWith('/public/')) return null;
  const r = await fetch(u, {
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'manual',
    signal: AbortSignal.timeout(30000),
  });
  const loc = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
  if (!loc) return null;
  const to = new URL(loc, u);
  const ok = to.protocol === 'https:' && to.hostname === 'storage.googleapis.com'
    && to.pathname.startsWith('/moa-agriwelfare-bucket/');
  return ok ? to.href : null;
}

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
  const query = req.query || {};
  if (query.file !== undefined) {
    if (Object.keys(query).length !== 1 || !validFile(query.file)) {
      return res.status(400).json({ error: 'file must be a report path such as /public/.../name.pdf, alone' });
    }
    try {
      const url = await downloadLink(query.file);
      if (!url) {
        console.error(`[agrireports relay] no storage link for ${query.file}`);
        return res.status(502).json({ error: 'no download link' });
      }
      return res.status(200).json({ url });
    } catch (err) {
      console.error(`[agrireports relay] link lookup failed for ${query.file}: ${err?.name || 'Error'}`);
      return res.status(502).json({ error: 'upstream unavailable' });
    }
  }
  const qs = new URLSearchParams({ 1: '1', type: '3' });
  for (const [k, v] of Object.entries(query)) {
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
