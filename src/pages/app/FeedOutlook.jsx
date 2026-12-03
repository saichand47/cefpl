import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabaseClient';

/* Feed price outlook from the FeedSight live tests (2026-12-03).

   public.feedsight_outlook has one row per forecast target, written every week by FeedSight
   scripts/publish_outlook.py from live/decisions.json, i.e. by the decision protocol that was
   registered before any live score existed (FeedSight sealed/live_decision_protocol.json):
   - published  the target's highest-priority model passed its live test at its single, pre-set
                look (10 scored weeks; 16 for soymeal) and has not fallen behind "no change"
                since. Only these rows carry a forecast (payload).
   - waiting    not decided yet; expected_decision is the earliest possible date. No score is
                shown before a decision.
   - failed     every model registered for the target failed.
   - withdrawn  published, then worse than "no change" at a later weekly scoring.
   Prices are per quintal (maize, soybean) and per tonne (soymeal), as in BuyingWatch. Rising
   prices are red, since CEFPL is buying. */

const ORDER = ['maize_1', 'maize_4', 'maize_avg4', 'soybean_1', 'soybean_4', 'soymeal_4'];

// Before the weekly job first fills the table: the registered targets and their earliest dates
// (first origin week 23 Nov 2026 + 10 weeks, or 16 for soymeal, + horizon; scored on the Tuesday).
const FALLBACK = [
  { slug: 'maize_1', target: 'Maize, next week', status: 'waiting', expected_decision: '2027-02-09' },
  { slug: 'maize_4', target: 'Maize, in 4 weeks', status: 'waiting', expected_decision: '2027-03-02' },
  { slug: 'maize_avg4', target: 'Maize, average of the next 4 weeks', status: 'waiting', expected_decision: '2027-03-02' },
  { slug: 'soybean_1', target: 'Soybean, next week', status: 'waiting', expected_decision: '2027-02-09' },
  { slug: 'soybean_4', target: 'Soybean, in 4 weeks', status: 'waiting', expected_decision: '2027-03-02' },
  { slug: 'soymeal_4', target: 'Soymeal (Indore, crush-implied), in 4 weeks', status: 'waiting', expected_decision: '2027-04-13' },
];

const UNIT = { 'Rs/quintal': 'per quintal', 'Rs/tonne': 'per tonne' };
const STALE_DAYS = 21;   // origin week is 8-15 days old in normal weeks (Monday origin, Tuesday run)

const fmt = (n) => (n == null ? '--' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }));
const day = (d, year = false) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN',
  year ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
const signed = (p) => (p == null ? '--' : `${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p).toFixed(1)}%`);
const tone = (p) => (p > 0.05 ? 'text-negative' : p < -0.05 ? 'text-positive-strong' : 'text-text-muted');
const below = (ratio) => (ratio == null ? null : ((1 - ratio) * 100).toFixed(1));
const ageDays = (d) => Math.floor((Date.now() - new Date(`${d}T00:00:00`).getTime()) / 86400000);
const isShown = (r) => r.status === 'published' && !!r.payload;

function useFeedOutlook() {
  const [rows, setRows] = useState(null);   // null while loading; [] if empty or unavailable
  useEffect(() => {
    let active = true;
    supabase.from('feedsight_outlook')
      .select('slug, target, status, source, expected_decision, origin_week, target_week, payload, run_date')
      .then(({ data, error }) => {
        if (!active) return;
        const known = (error ? [] : data || []).filter((r) => ORDER.includes(r.slug));
        setRows(known.sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug)));
      });
    return () => { active = false; };
  }, []);
  return rows;
}


function statusText(r) {
  if (r.status === 'waiting') return r.expected_decision ? `result from ${day(r.expected_decision, true)}` : 'result pending';
  if (r.status === 'failed') return 'no model passed its live test, so there is no forecast';
  if (r.status === 'withdrawn') return 'forecast taken down: it fell behind “no change” after it was published';
  return 'forecast not available this week';
}

function StatusList({ rows }) {
  return (
    <ul className="mt-2.5 max-w-3xl space-y-1 text-[12.5px] leading-relaxed text-text-secondary">
      {rows.map((r) => (
        <li key={r.slug}><b className="text-text-main">{r.target}</b> — {statusText(r)}</li>
      ))}
    </ul>
  );
}

function when(row) {
  const p = row.payload;
  return p.kind === 'average'
    ? `average of the weeks of ${day(p.first_week)} – ${day(row.target_week)}`
    : `week of ${day(row.target_week)}`;
}

function record(row) {
  const p = row.payload, r = p.record || {};
  const at = below(r.ratio_at_decision), now = below(r.ratio_now), region = below(r.region_ratio_at_decision);
  const parts = [];
  if (r.decided_on && at != null) {
    parts.push(`Passed its live test on ${day(r.decided_on, true)}: over ${r.weeks_at_decision} weeks its average error was ${at}% smaller than assuming the price stays the same`
      + (p.crop === 'Maize' && region != null ? ` (${region}% in your buying states).` : '.'));
  }
  if (now != null && r.weeks_now && r.weeks_now !== r.weeks_at_decision) {
    parts.push(`Over all ${r.weeks_now} weeks so far: ${now}% smaller.`);
  }
  parts.push('It is taken down if it falls behind “no change”.');
  return parts.join(' ');
}

function OutlookCard({ row }) {
  const p = row.payload, g = p.region;
  const stale = ageDays(row.origin_week) > STALE_DAYS;
  return (
    <div className="@container rounded-panel border border-line bg-white px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[13.5px] font-bold text-text-main">{row.target}</h2>
        <p className="num text-[11px] text-text-muted">model {p.test}</p>
      </div>
      <p className="micro-label mt-2 text-[10px] text-text-muted">{g.label} · ₹ {UNIT[p.unit] || ''}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <p className="num text-[22px] font-semibold text-text-main">₹{fmt(g.now)} → ₹{fmt(g.forecast)}</p>
        <p className={`num text-[13px] font-semibold ${tone(g.change_pct)}`}>{signed(g.change_pct)}</p>
      </div>
      <p className="num text-[11.5px] text-text-muted">
        week of {day(row.origin_week)} → {when(row)}
        {g.lo_pct != null && (
          // across markets: the median market's range; soymeal is a single series
          <> · {p.by_state?.length ? 'a typical market’s ' : ''}80% range: {signed(g.lo_pct)} to {signed(g.hi_pct)}</>
        )}
      </p>
      {p.by_state?.length > 0 && (
        // Optional columns follow the card's own width (@container), since cards sit side by side.
        <table className="num mt-3 w-full text-[12.5px]">
          <thead>
            <tr className="text-[10.5px] text-text-muted">
              <th className="pb-1 pr-2 text-left font-medium">State</th>
              <th className="hidden px-2 pb-1 text-right font-medium @md:table-cell">Markets</th>
              <th className="px-1.5 pb-1 text-right font-medium @md:px-2">Now</th>
              <th className="px-1.5 pb-1 text-right font-medium @md:px-2">Forecast</th>
              <th className="pb-1 pl-1.5 text-right font-medium @md:pl-2">Change</th>
              {g.lo_pct != null && <th className="hidden pb-1 pl-3 text-right font-medium @lg:table-cell">80% range</th>}
            </tr>
          </thead>
          <tbody>
            {p.by_state.map((b) => (
              <tr key={b.state} className="border-t border-line">
                <td className="py-1.5 pr-2 font-semibold text-text-main @md:whitespace-nowrap">{b.state}</td>
                <td className="hidden px-2 py-1.5 text-right text-text-muted @md:table-cell">{b.markets}</td>
                <td className="whitespace-nowrap px-1.5 py-1.5 text-right text-text-main @md:px-2">₹{fmt(b.now)}</td>
                <td className="whitespace-nowrap px-1.5 py-1.5 text-right text-text-main @md:px-2">₹{fmt(b.forecast)}</td>
                <td className={`whitespace-nowrap py-1.5 pl-1.5 text-right font-semibold @md:pl-2 ${tone(b.change_pct)}`}>{signed(b.change_pct)}</td>
                {g.lo_pct != null && (
                  <td className="hidden whitespace-nowrap py-1.5 pl-3 text-right text-[11.5px] text-text-muted @lg:table-cell">
                    {b.lo_pct == null ? '--' : `${signed(b.lo_pct)} to ${signed(b.hi_pct)}`}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-2.5 text-[11.5px] leading-relaxed text-text-muted">{record(row)}</p>
      {stale && (
        <p className="mt-1.5 text-[11.5px] font-semibold text-negative">
          Not updated since the week of {day(row.origin_week, true)}: the weekly update is late.
        </p>
      )}
    </div>
  );
}

function OutlookPanel({ rows }) {
  const shown = rows.filter(isShown), others = rows.filter((r) => !isShown(r));
  return (
    <div className="space-y-4">
      <div className="rounded-panel border border-line bg-white px-5 py-4">
        <h1 className="text-[15px] font-bold text-text-main">Price outlook</h1>
        <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-text-secondary">
          Shown because these forecasts beat simply assuming today&apos;s price holds, in a live test: every week the
          model recorded its forecasts before the prices were known, and it was judged once, on a date fixed in
          advance. Prices are medians across reporting mandis. Rising prices are shown in red, since you are buying.
        </p>
        {others.length > 0 && <StatusList rows={others} />}
      </div>
      {/* two per row only where each card still has room for its table (sidebar is 208px) */}
      <div className="grid gap-4 xl:grid-cols-2">
        {shown.map((r) => <OutlookCard key={r.slug} row={r} />)}
      </div>
    </div>
  );
}

function NoOutlookCard({ rows }) {
  return (
    <div className="rounded-panel border border-line bg-white px-5 py-4">
      <h1 className="text-[15px] font-bold text-text-main">No reliable price outlook right now</h1>
      <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-text-secondary">
        We only publish a forecast once it has beaten simply assuming today&apos;s price holds, on prices the model
        had never seen. New models for maize, soybean and soymeal are being tested live: each week they record their
        forecasts before the prices are known, and each is judged once, on a date fixed in advance. A forecast
        appears here only if its model passes:
      </p>
      <StatusList rows={rows?.length ? rows : FALLBACK} />
      <p className="mt-2.5 max-w-3xl text-[12px] leading-relaxed text-text-muted">
        A week without mandi prices pushes a date back. Until then, use the current prices below as your reference.
        Earlier models did not pass: the maize model tested on January–November 2026 kept expecting prices to fall
        while they rose, and no soybean model had beaten &ldquo;no change&rdquo;. The July 2026 forecasts have been
        retired; their track record is on the{' '}
        <Link to="/app/feedsight/accuracy" className="font-semibold text-accent hover:underline">Forecast History</Link> page.
      </p>
    </div>
  );
}

function OutlookLoading() {
  return (
    <div className="rounded-panel border border-line bg-white px-5 py-4">
      <p className="text-[12.5px] text-text-muted">Loading the price outlook…</p>
    </div>
  );
}

// The page's outlook block: loading, then the forecasts that passed, or the dates still to come.
export default function FeedOutlook() {
  const rows = useFeedOutlook();
  if (rows === null) return <OutlookLoading />;
  return rows.some(isShown) ? <OutlookPanel rows={rows} /> : <NoOutlookCard rows={rows} />;
}
