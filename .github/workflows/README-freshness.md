# FeedSight freshness alert — setup (one action required from the repo owner)

`feedsight-freshness-alert.yml` runs daily on GitHub and fails — sending you GitHub's
standard "workflow run failed" email — if the newest FeedSight batch in Supabase is
older than 48 hours.

It watches the **outcome** (what actually reached Supabase), not the laptop, so it
fires whether the Mac is asleep, offline, or the daily job is failing silently. That
is exactly the gap that let the 2026-08-05 incident run undetected for five days.

## The one thing you must do

Add two **repository secrets** (Settings → Secrets and variables → Actions → New
repository secret). Paste the values there — **do not put them in a file, a commit,
or a chat message.** GitHub encrypts them and they are never printed by this workflow.

| Secret name | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` (Supabase → Project Settings → Data API) |
| `SUPABASE_ANON_KEY` | the **anon / publishable** key from the same page |

Use the **anon** key only — never the service-role key. The workflow performs a single
read of one column (`created_at`) and writes nothing.

### Read path — RESOLVED 2026-08-05 (RLS-safe, verified)
Anon is denied on `feedsight_latest` and `feedsight_forecasts` (`42501`), so the alert
reads a dedicated aggregate-only beacon instead:

```sql
-- applied 2026-08-05 as migration feedsight_freshness_beacon
create or replace function public.feedsight_freshness()
returns table (last_batch_at timestamptz, last_refresh_week date)
language sql security definer set search_path = public stable
as $$ select max(created_at), max(refresh_week) from public.feedsight_forecasts $$;

revoke all on function public.feedsight_freshness() from public;
grant execute on function public.feedsight_freshness() to anon, authenticated;
```

Why this shape:
- Returns **two aggregate timestamps only** — no prices, no markets, no user data.
- `SECURITY DEFINER` is required because the base table has RLS; `set search_path = public`
  pins resolution so the definer context cannot be hijacked.
- Privilege granted is **EXECUTE on this one function**. No RLS policy was added, altered
  or relaxed anywhere.

Verified after applying:
| Check | Result |
|---|---|
| anon `POST /rpc/feedsight_freshness` | **200** — `{"last_batch_at":"2026-07-29T11:33:20Z","last_refresh_week":"2026-07-26"}` |
| anon `GET /feedsight_latest` | **401** `42501` — still blocked |
| anon `GET /feedsight_forecasts` | **401** `42501` — still blocked |
| end-to-end alert logic | age 166.4h > 48h -> **would alert (exit 1)**, correct |

**Rollback:** `drop function public.feedsight_freshness();` — nothing else references it.

## Tuning
`MAX_AGE_HOURS` is set in the workflow env (default `48`). The daily job publishes every
day, so 48h tolerates one missed run before alerting.

## What it does not do
It does not check *correctness*, only *freshness*. A pipeline that publishes fresh but
wrong numbers would still pass — that is what the upload gate
(`validate_latest_forecasts`) and the ingestion guard are for.
