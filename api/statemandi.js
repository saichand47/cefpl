// Karnataka marketing board (KRAMA) "Commoditywise Daily Report", relayed for the FeedSight
// same-day state-board job (runs in Vercel bom1, Mumbai).
//
// Why: krama.karnataka.gov.in does not answer GitHub-hosted runners (connection timeout, verified
// 2026-12-03), like data.gov.in and agriwelfare.gov.in (see datagov.js, agrireports.js).
// FeedSight's integration/cefpl/scripts/state_mandi_prices.py gets one date's report through this
// relay and parses it itself. The relay fills in the board's report form the way a browser does,
// Reports/Main_rep (report C plus the date) -> reports/Commadity (tick the commodities) ->
// reports/CommadityRep, and stops where the board stops.
//
// Locked down like datagov.js:
//   - requires `Authorization: Bearer <FEEDSIGHT_RELAY_TOKEN>` (constant-time check)
//   - GET only; ONE upstream: the board's public report pages, redirects followed on that host only
//   - two parameters, each validated: date (YYYY-MM-DD, today or up to 31 days back, India time)
//     and boxes (the commodity checkboxes, e.g. 4,13); responses are never cached
// Answers {stage, url, html} with the last page reached: stage 'form' (the report form has
// changed), 'pick' (the board did not open the commodity list: date not published yet, or a
// message) or 'report' (the report itself).
import { timingSafeEqual } from 'node:crypto';

const ORIGIN = 'https://krama.karnataka.gov.in';
const START = `${ORIGIN}/Reports/Main_rep`;
const USER_AGENT = 'FeedSight/1.0 (+https://cefpl.in)';
const MAX_HTML = 4_000_000;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

class RelayError extends Error {}

function authorized(header) {
  const token = process.env.FEEDSIGHT_RELAY_TOKEN || '';
  const m = /^Bearer (.+)$/.exec(header || '');
  if (token.length < 32 || !m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v) return null;
  const todayIst = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const back = (Date.parse(`${todayIst}T00:00:00Z`) - t) / 86400000;
  return back >= 0 && back <= 31 ? v : null;
}

function validBoxes(v) {
  if (typeof v !== 'string' || !/^\d{1,2}(,\d{1,2}){0,4}$/.test(v)) return null;
  const list = v.split(',');
  return new Set(list).size === list.length ? list : null;
}

function unescapeHtml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

// The page's hidden ASP.NET fields (__VIEWSTATE and friends), posted back unchanged.
function hidden(html) {
  const out = {};
  for (const m of html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"/g)) {
    out[m[1]] = unescapeHtml(m[2]);
  }
  return out;
}

// The report form still has the fields posted below (same check as the Python script).
const formOk = (html) =>
  ['name="__VIEWSTATE"', '_ctl0:MainContent:TxtDate', '_ctl0:MainContent:RadBtnSel'].every((s) => html.includes(s));

// A minimal browser for one site: session cookies, redirects followed on the board's host only.
function browser(signal) {
  const jar = new Map();
  return async function request(start, body) {
    let url = start;
    let method = body ? 'POST' : 'GET';
    for (let hop = 0; hop <= 5; hop += 1) {
      const u = new URL(url);
      if (u.origin !== ORIGIN) throw new RelayError('redirect off the board site');
      const headers = { 'User-Agent': USER_AGENT, Accept: 'text/html' };
      if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const r = await fetch(u, { method, headers, body: method === 'POST' ? body : undefined, redirect: 'manual', signal });
      for (const c of r.headers.getSetCookie()) {
        const m = /^\s*([^=;\s]+)=([^;]*)/.exec(c);
        if (m) jar.set(m[1], m[2]);
      }
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) {
        await r.arrayBuffer().catch(() => {});
        url = new URL(loc, u).href;
        if (r.status !== 307 && r.status !== 308) { method = 'GET'; body = undefined; }
        continue;
      }
      if (!r.ok) throw new RelayError(`upstream HTTP ${r.status}`);
      const html = await r.text();
      if (html.length > MAX_HTML) throw new RelayError('upstream page too large');
      return { url: u.href, html };
    }
    throw new RelayError('too many redirects');
  };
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
  const q = req.query || {};
  const extra = Object.keys(q).find((k) => k !== 'date' && k !== 'boxes');
  if (extra) return res.status(400).json({ error: `parameter not allowed: ${extra}` });
  const date = validDate(q.date);
  const boxes = validBoxes(q.boxes);
  if (!date || !boxes) {
    return res.status(400).json({ error: 'need date=YYYY-MM-DD (today or up to 31 days back) and boxes like 4,13' });
  }
  const [y, m, d] = date.split('-');
  const request = browser(AbortSignal.timeout(80000));
  try {
    const page = await request(START);
    if (!formOk(page.html)) return res.status(200).json({ stage: 'form', ...page });
    const pickForm = {
      ...hidden(page.html),
      '_ctl0:MainContent:RadBtnSel': 'C',
      '_ctl0:MainContent:TxtDate': `${d}/${m}/${y}`,
      '_ctl0:MainContent:BtnRep': 'View Report',
    };
    const pick = await request(START, new URLSearchParams(pickForm).toString());
    if (!pick.url.includes('Commadity')) return res.status(200).json({ stage: 'pick', ...pick });
    const repForm = hidden(pick.html);
    for (const box of boxes) repForm[`_ctl0:MainContent:${box}`] = 'on';
    repForm['_ctl0:MainContent:BtnRep'] = 'View Report';
    const rep = await request(pick.url, new URLSearchParams(repForm).toString());
    return res.status(200).json({ stage: 'report', ...rep });
  } catch (err) {
    const what = err instanceof RelayError ? err.message
      : err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'upstream timed out' : 'upstream unavailable';
    console.error(`[statemandi relay] ${what} (${err?.name || 'Error'})`);
    return res.status(502).json({ error: what });
  }
}
