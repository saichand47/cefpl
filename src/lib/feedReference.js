import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

// Reference prices for what CEFPL buys, from FeedSight (Supabase, updated daily):
//   maize    weekly median modal price in the buying states (view feedsight_maize_region_weekly,
//            Telangana / Karnataka / Madhya Pradesh / Andhra Pradesh), ₹/quintal -> ₹/kg
//   soymeal  Indore ex-factory: SOPA's quote where published, else the crush-implied estimate
//            (feedsight_soymeal_estimate), ₹/tonne -> ₹/kg
// Each comes with the change over 4 weeks. Fetched once per page load and shared.
// Replaces the manual quotes as the default feed-cost figures (review 2026-12-01: the manual
// quote table had no entries, so Feed Costs showed nothing).

let request = null;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

export function maizeReference(rows) {
  // rows: {week_start, state, median_modal}; the region price per week is the median across states
  const byWeek = new Map();
  for (const r of rows || []) {
    if (r.median_modal == null) continue;
    if (!byWeek.has(r.week_start)) byWeek.set(r.week_start, []);
    byWeek.get(r.week_start).push(Number(r.median_modal));
  }
  const weeks = [...byWeek.keys()].filter((w) => byWeek.get(w).length >= 2).sort();
  if (!weeks.length) return null;
  const last = weeks[weeks.length - 1];
  const prev = weeks.length > 4 ? weeks[weeks.length - 5] : null;
  const now = median(byWeek.get(last)), then = prev ? median(byWeek.get(prev)) : null;
  return { rsKg: now / 100, week: last, states: byWeek.get(last).length, change4wPct: then ? (now / then - 1) * 100 : null };
}

export function soymealReference(rows) {
  // rows: newest first, {week_start, implied_rs_t, quoted_rs_t}
  const v = (r) => Number(r.quoted_rs_t ?? r.implied_rs_t);
  if (!rows?.length) return null;
  const last = rows[0], prev = rows.length > 4 ? rows[4] : null;
  return { rsKg: v(last) / 1000, week: last.week_start, estimate: last.quoted_rs_t == null,
    change4wPct: prev ? (v(last) / v(prev) - 1) * 100 : null };
}

function load() {
  if (!request) {
    request = Promise.all([
      supabase.from('feedsight_maize_region_weekly').select('week_start, state, median_modal')
        .order('week_start', { ascending: false }).limit(40),
      supabase.from('feedsight_soymeal_estimate').select('week_start, implied_rs_t, quoted_rs_t')
        .order('week_start', { ascending: false }).limit(6),
    ]).then(([z, m]) => {
      if (z.error || m.error) { request = null; return null; }
      return { maize: maizeReference(z.data), soymeal: soymealReference(m.data) };
    }).catch(() => { request = null; return null; });
  }
  return request;
}

export function useFeedReference() {
  const [ref, setRef] = useState(null);
  useEffect(() => {
    let active = true;
    load().then((r) => { if (active) setRef(r); });
    return () => { active = false; };
  }, []);
  return ref;
}
