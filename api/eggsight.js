// Read-only CDN relay for the EggSight API (api.cefpl.in on Render).
//
// Why: Render's free tier sleeps after ~15 min idle and takes ~50s to wake, so
// the first visitor to cefpl.in waited that long for prices. EggSight data only
// changes twice a day, so responses are cached on Vercel's CDN: fresh for 10
// minutes, then served stale (instantly) for up to a day while a background
// request refreshes them. Visitors almost never hit a cold start.
//
// Reached via the rewrite /api/eggsight/<path> -> /api/eggsight?path=<path>
// (vercel.json). Only GET, and only an allowlist of read endpoints, are
// relayed; everything else (e.g. POST /analyst) goes to the API directly.

const UPSTREAM = (process.env.VITE_EGGSIGHT_API_URL || 'https://api.cefpl.in').replace(/\/$/, '');

const ALLOWED = [
  /^forecast$/,
  /^forecast\/full$/,
  /^latest$/,
  /^accuracy$/,
  /^zones$/,
  /^analyst\/context$/,
  /^scorecard$/,
  /^history\/[A-Za-z0-9 ().,_-]{1,60}$/,
];

const PASS_PARAMS = ['days'];

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method not allowed' });
  }

  let path = String(req.query.path || '').replace(/^\/+|\/+$/g, '');
  try {
    path = decodeURIComponent(path);
  } catch {
    return res.status(400).json({ error: 'bad path' });
  }
  if (!ALLOWED.some((re) => re.test(path))) {
    return res.status(404).json({ error: 'not found' });
  }

  const qs = new URLSearchParams();
  for (const k of PASS_PARAMS) {
    const v = req.query[k];
    if (typeof v === 'string' && /^\d{1,4}$/.test(v)) qs.set(k, v);
  }
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const url = `${UPSTREAM}/${encodedPath}${qs.size ? `?${qs}` : ''}`;

  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(55000) });
    const body = await r.text();
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    if (r.ok) {
      // Browser: always revalidate. CDN: fresh 10 min, then stale-while-revalidate for a day.
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader('CDN-Cache-Control', 'max-age=600, stale-while-revalidate=86400');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    return res.status(r.status).send(body);
  } catch (err) {
    console.error(`[eggsight relay] upstream failed for ${path}: ${err?.name || 'Error'}`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({ error: 'forecast service unavailable' });
  }
}
