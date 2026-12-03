import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';

/* What CEFPL buys: soymeal (Indore) and maize in its buying states.
   - feedsight_soymeal_estimate: SOPA's real Indore ex-factory quote where SOPA published one
     (quoted_source 'SOPA Indore'; its meal table stopped on 2026-07-31), else a crush-implied
     estimate from Madhya Pradesh soybean mandi prices and SOPA's soy-oil rate (FeedSight
     config/soymeal_crush.json; out of sample on 2023 - Jul 2026: level MAPE 5.4%, 4-week change
     correlation 0.92). Plant quotes logged below (Feed Costs, soymeal) set quoted_rs_t for their
     week (median, Rs/t) with quoted_source 'cefpl.in quotes (n): <plants>'. A plant is not Indore,
     so those are shown beside the Indore line as a comparison, never plotted on it.
   - feedsight_maize_region_weekly: weekly median maize price per buying state (last 26 weeks).
   Prices, not forecasts. */

const STATES = ['Telangana', 'Karnataka', 'Madhya Pradesh', 'Andhra Pradesh'];
const fmt = (n, d = 0) => (n == null ? '--' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: d }));
const pct = (a, b) => (a == null || b == null || !b ? null : (a / b - 1) * 100);
const fmtWeek = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const isSopa = (r) => r.quoted_rs_t != null && r.quoted_source === 'SOPA Indore';
/** 'cefpl.in quotes (3): Kirti Solapur, Ruchi Latur' -> 'Kirti Solapur, Ruchi Latur · median of 3 quotes' */
function plantLabel(src) {
  const m = /^cefpl\.in quotes \((\d+)\)(?::\s*(.*))?$/.exec(src || '');
  if (!m) return src || 'entered by hand';
  const n = Number(m[1]);
  return `${m[2] || 'plant not named'}${n > 1 ? ` · median of ${n} quotes` : ''}`;
}

function Spark({ points, height = 34, width = 150 }) {
  // points: [{v, dashed}] oldest -> newest
  const vs = points.map((p) => p.v).filter((v) => v != null);
  if (vs.length < 2) return null;
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * width, height - 2 - ((p.v - lo) / span) * (height - 4)]);
  const seg = (dashed) => xy.map(([x, y], i) => {
    if (i === 0 || points[i].v == null || points[i - 1].v == null || !!points[i].dashed !== dashed) return null;
    return <line key={`${dashed}${i}`} x1={xy[i - 1][0]} y1={xy[i - 1][1]} x2={x} y2={y}
      stroke="currentColor" strokeWidth="1.6" strokeDasharray={dashed ? '3 3' : undefined} />;
  });
  return (
    <svg width={width} height={height} className="text-accent" aria-hidden="true">
      {seg(false)}{seg(true)}
    </svg>
  );
}

export default function BuyingWatch() {
  const [meal, setMeal] = useState(null);
  const [maize, setMaize] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      // newest 60 weeks (the table only grows), returned newest-first and reversed below
      supabase.from('feedsight_soymeal_estimate').select('week_start, implied_rs_t, quoted_rs_t, quoted_source')
        .order('week_start', { ascending: false }).limit(60),
      supabase.from('feedsight_maize_region_weekly').select('week_start, state, median_modal, markets')
        .order('week_start', { ascending: true }),
    ]).then(([m, z]) => {
      if (!active) return;
      if (m.error || z.error) { setErr((m.error || z.error).message); return; }
      setMeal([...(m.data || [])].reverse()); setMaize(z.data || []);
    });
    return () => { active = false; };
  }, []);

  const mealView = useMemo(() => {
    if (!meal?.length) return null;
    const pts = meal.slice(-26).map((r) => ({ v: Number(isSopa(r) ? r.quoted_rs_t : r.implied_rs_t), dashed: !isSopa(r), w: r.week_start }));
    const last = pts[pts.length - 1], prev = pts.length > 4 ? pts[pts.length - 5] : null;
    const lastQuoted = [...meal].reverse().find(isSopa);
    // newest week with a real quote that is not SOPA's Indore rate (plant quotes logged on Feed Costs)
    const plant = [...meal].reverse().find((r) => r.quoted_rs_t != null && !isSopa(r));
    return { pts, last, chg: pct(last.v, prev?.v), lastQuoted, plant: plant && {
      week: plant.week_start, price: Number(plant.quoted_rs_t), label: plantLabel(plant.quoted_source),
      gap: pct(Number(plant.quoted_rs_t), Number(plant.implied_rs_t)) } };
  }, [meal]);

  const maizeView = useMemo(() => {
    if (!maize?.length) return [];
    return STATES.map((s) => {
      const rows = maize.filter((r) => r.state === s);
      if (!rows.length) return { state: s };
      const last = rows[rows.length - 1], prev = rows.length > 4 ? rows[rows.length - 5] : null;
      return { state: s, price: Number(last.median_modal), week: last.week_start, markets: last.markets,
        chg: pct(Number(last.median_modal), prev ? Number(prev.median_modal) : null),
        pts: rows.map((r) => ({ v: Number(r.median_modal) })) };
    });
  }, [maize]);

  if (err) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
      <div className="rounded-panel border border-line bg-white px-5 py-4">
        <p className="micro-label text-[10px] text-text-muted">Soymeal (DOC) · Indore ex-factory · ₹ per tonne</p>
        {mealView ? (
          <>
            <div className="mt-2 flex items-end justify-between gap-3">
              <div>
                <p className="num text-[24px] font-semibold text-text-main">₹{fmt(mealView.last.v)}</p>
                <p className="num text-[12px] text-text-muted">
                  week of {fmtWeek(mealView.last.w)}
                  {mealView.chg != null && (
                    <span className={`ml-2 font-semibold ${mealView.chg > 0 ? 'text-negative' : 'text-positive-strong'}`}>
                      {mealView.chg > 0 ? '+' : '−'}{Math.abs(mealView.chg).toFixed(1)}% in 4 weeks
                    </span>
                  )}
                </p>
              </div>
              <Spark points={mealView.pts} />
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-text-muted">
              {mealView.last.dashed ? (
                <>
                  <b className="text-text-secondary">Estimate.</b> SOPA stopped publishing soymeal rates after{' '}
                  {mealView.lastQuoted ? fmtWeek(mealView.lastQuoted.week_start) : 'July 2026'}; since then this is
                  derived from Madhya Pradesh soybean mandi prices and SOPA&apos;s soy-oil rate (dashed line). Tested on
                  2023 – Jul 2026 quotes it was not fitted on, it was off by about 5% on average; its 4-week moves
                  followed SOPA&apos;s closely (correlation 0.92).
                </>
              ) : 'SOPA quoted price.'}
            </p>
            {mealView.plant && (
              <p className="num mt-2 border-t border-line pt-2 text-[12px] text-text-muted">
                <b className="text-text-secondary">Plant quote</b>, week of {fmtWeek(mealView.plant.week)}:{' '}
                <span className="font-semibold text-text-main">₹{fmt(mealView.plant.price)}</span> ({mealView.plant.label})
                {mealView.plant.gap != null && (
                  <>, {Math.abs(mealView.plant.gap).toFixed(1)}% {mealView.plant.gap > 0 ? 'above' : 'below'} the Indore
                    estimate for that week (includes any location difference)</>
                )}.
              </p>
            )}
          </>
        ) : <p className="mt-2 text-[12px] text-text-muted">Loading…</p>}
      </div>

      <div className="rounded-panel border border-line bg-white px-5 py-4">
        <p className="micro-label text-[10px] text-text-muted">Maize in your buying states · weekly median modal price · ₹ per quintal</p>
        <table className="num mt-2 w-full text-[13px]">
          <tbody>
            {maizeView.map((r) => (
              <tr key={r.state} className="border-t border-line first:border-t-0">
                <td className="py-2 pr-2 font-semibold text-text-main">{r.state}</td>
                <td className="px-2 py-2 text-right text-text-main">₹{fmt(r.price)}</td>
                <td className={`px-2 py-2 text-right text-[12px] font-semibold ${r.chg > 0 ? 'text-negative' : r.chg < 0 ? 'text-positive-strong' : 'text-text-muted'}`}>
                  {r.chg == null ? '--' : `${r.chg > 0 ? '+' : '−'}${Math.abs(r.chg).toFixed(1)}%`}
                  <span className="ml-1 font-normal text-text-muted">4w</span>
                </td>
                <td className="hidden px-2 py-2 text-right text-[11.5px] text-text-muted sm:table-cell">{r.markets ?? '--'} mkts</td>
                <td className="py-1 pl-2 text-right">{r.pts && <Spark points={r.pts} width={110} height={26} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11.5px] text-text-muted">
          Median across reporting mandis (data.gov.in), last 26 weeks{maizeView[0]?.week ? `, latest week of ${fmtWeek(maizeView[0].week)}` : ''}.
          Rising prices are shown in red, since you are buying.
        </p>
      </div>
    </div>
  );
}
