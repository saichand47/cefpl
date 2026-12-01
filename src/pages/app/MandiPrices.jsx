import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';

// Latest mandi prices from data.gov.in (FeedSight daily price job, GitHub
// Actions -> Supabase feedsight_mandi_prices / feedsight_mandi_latest view).
// Price-only: the source has no arrivals. Independent of the forecast batch,
// so it stays current even when forecasts are stale.

const CORE_FIVE = ['Maharashtra', 'Madhya Pradesh', 'Telangana', 'Karnataka', 'Andhra Pradesh'];
const fmt = (n) => (n == null ? '--' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }));
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const daysBetween = (a, b) => Math.round((new Date(a) - new Date(b)) / 864e5);

export default function MandiPrices() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [crop, setCrop] = useState('Maize');
  const [state, setState] = useState('core');
  const [q, setQ] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const PAGE = 1000;
      let all = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('feedsight_mandi_latest').select('*').range(from, from + PAGE - 1);
        if (!active) return;
        if (error) { setErr(error.message); return; }
        all = all.concat(data || []);
        if (!data || data.length < PAGE) break;
      }
      if (active) setRows(all);
    })();
    return () => { active = false; };
  }, []);

  const asOf = useMemo(() => (rows?.length ? rows.reduce((m, r) => (r.price_date > m ? r.price_date : m), '') : null), [rows]);

  const summary = useMemo(() => {
    if (!rows || !asOf) return [];
    return ['Maize', 'Soybean'].map((c) => {
      const recent = rows.filter((r) => r.crop === c && CORE_FIVE.includes(r.state) && daysBetween(asOf, r.price_date) <= 3);
      return { crop: c, median: median(recent.map((r) => Number(r.modal_price))), markets: recent.length };
    });
  }, [rows, asOf]);

  const states = useMemo(() => (rows ? [...new Set(rows.filter((r) => r.crop === crop).map((r) => r.state))].sort() : []), [rows, crop]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    return rows
      .filter((r) => r.crop === crop
        && (state === 'all' || (state === 'core' ? CORE_FIVE.includes(r.state) : r.state === state))
        && (!q || r.market.toLowerCase().includes(q.toLowerCase()) || r.district.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => (b.price_date > a.price_date ? 1 : b.price_date < a.price_date ? -1 : a.market.localeCompare(b.market)));
  }, [rows, crop, state, q]);

  return (
    <div className="rounded-panel border border-line bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-[12px]">
        <h2 className="text-[13px] font-bold">
          Latest mandi prices{' '}
          <span className="font-normal text-text-muted">
            data.gov.in · {asOf ? <>as of <b className="num font-semibold text-text-main">{asOf}</b></> : 'loading…'} · updated daily
          </span>
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select value={crop} onChange={(e) => { setCrop(e.target.value); setState('core'); }} className="rounded-panel border border-line px-2 py-1">
            <option>Maize</option><option>Soybean</option></select>
          <select value={state} onChange={(e) => setState(e.target.value)} className="rounded-panel border border-line px-2 py-1">
            <option value="core">Core 5 states</option><option value="all">All states</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="market / district…" className="w-36 rounded-panel border border-line px-2 py-1 outline-none focus:border-accent" />
        </div>
      </div>

      <div className="flex flex-wrap border-b border-line">
        {summary.map((s) => (
          <div key={s.crop} className="flex-1 border-r border-line px-4 py-2.5 last:border-r-0">
            <p className="micro-label text-[9.5px] text-text-muted">{s.crop} · median modal, core 5 states</p>
            <p className="num text-[19px] font-semibold leading-tight">₹{fmt(s.median)} <span className="text-[11px] font-normal text-text-muted">/ quintal · {s.markets} markets, last 3 days</span></p>
          </div>
        ))}
        {!summary.length && <div className="h-[58px] w-full animate-pulse bg-neutral-100" />}
      </div>

      {err && <div className="px-4 py-3 text-[12px] text-negative">Failed to load prices: {err}</div>}
      <div className="max-h-[360px] overflow-auto">
        <table className="w-full min-w-[560px] text-[12.5px]">
          <thead><tr className="border-b border-line">
            {['State', 'District', 'Market', 'Date'].map((h) => (
              <th key={h} className="micro-label sticky top-0 bg-bg-alt px-3 py-1.5 text-left text-[9.5px] text-text-muted">{h}</th>))}
            {['Modal ₹', 'Min–Max ₹'].map((h) => (
              <th key={h} className="micro-label sticky top-0 bg-bg-alt px-3 py-1.5 text-right text-[9.5px] text-text-muted">{h}</th>))}
          </tr></thead>
          <tbody>
            {rows ? filtered.map((r) => {
              const old = asOf && daysBetween(asOf, r.price_date) > 3;
              return (
                <tr key={`${r.state}|${r.district}|${r.market}`} className={`border-b border-line/60 last:border-0 ${old ? 'text-text-muted' : ''}`}>
                  <td className="px-3 py-1.5">{r.state}</td>
                  <td className="px-3 py-1.5 text-text-muted">{r.district}</td>
                  <td className="px-3 py-1.5 font-medium">{r.market}</td>
                  <td className="px-3 py-1.5 num">{r.price_date}{old ? ` · ${daysBetween(asOf, r.price_date)}d old` : ''}</td>
                  <td className="px-3 py-1.5 num text-right font-semibold">₹{fmt(r.modal_price)}</td>
                  <td className="px-3 py-1.5 num text-right text-text-muted">{fmt(r.min_price)}–{fmt(r.max_price)}</td>
                </tr>
              );
            }) : Array.from({ length: 6 }).map((_, i) => (
              <tr key={i}><td colSpan="6" className="px-3 py-2"><div className="h-3 animate-pulse rounded bg-neutral-100" /></td></tr>
            ))}
            {rows && !filtered.length && (
              <tr><td colSpan="6" className="px-3 py-4 text-center text-text-muted">No markets match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line px-4 py-1.5 text-[11px] text-text-muted">
        Newest reported price per market (average across varieties that day) for markets that reported in the last 90 days, ₹ per quintal. Source: data.gov.in daily mandi
        prices, which typically publishes with a one-day lag and revises recent days. Arrivals are not available from this source.
      </div>
    </div>
  );
}
