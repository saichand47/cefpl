// Supabase keep-alive endpoint. Since 2026-12-01 the daily keep-alive itself runs inside
// api/cron.js (Vercel Cron, twice a day), and since 2026-12-03 the FeedSight monitor checks
// Supabase directly (this endpoint refuses it: it has no CRON_SECRET). Kept for manual checks only.
//
// Why: the Supabase project is on the free plan, which pauses a project after
// ~7 days without activity. When FeedSight stopped publishing in Aug 2026 nothing
// else touched the database, the project paused, and the cefpl.in portal login
// went down unnoticed. A GitHub scheduled workflow is not enough on its own:
// GitHub disables scheduled workflows in repos with no commits for 60 days.
//
// What it does: one call to public.keepalive(), a SECURITY INVOKER function
// that just returns 1 and reads no table (anon may EXECUTE it). Writes nothing. Uses the same public anon key the browser bundle
// already ships, so no new secret is introduced.
//
// Security: if CRON_SECRET is set in Vercel, only requests carrying
// `Authorization: Bearer <CRON_SECRET>` (which Vercel Cron sends automatically)
// are accepted. Without it the endpoint is open, which is harmless: it only
// performs the same read anyone can already do with the public anon key.

export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error('[keepalive] Supabase URL / anon key env vars are not set');
    return res.status(500).json({ ok: false, error: 'supabase env vars missing' });
  }

  const started = Date.now();
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/keepalive`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(20000),
    });
    const ms = Date.now() - started;
    if (!r.ok) {
      // A paused project typically fails DNS/connection or returns 5xx here.
      console.error(`[keepalive] Supabase responded ${r.status} in ${ms}ms`);
      return res.status(502).json({ ok: false, status: r.status, ms });
    }
    console.log(`[keepalive] Supabase OK in ${ms}ms`);
    return res.status(200).json({ ok: true, ms });
  } catch (err) {
    console.error(`[keepalive] Supabase unreachable: ${err?.name || 'Error'}`);
    return res.status(502).json({ ok: false, error: 'supabase unreachable' });
  }
}
