// Per-horizon reliability flags for the EggSight forecast display.
//
// Since 2026-11-29 every horizon is served by EggSight v4 (one model pooled over
// all NECC zones), which passed a one-time sealed test on Jan 2025 - Nov 2026,
// data never used to build it. Hyderabad typical error vs "no change":
//   1-day ±₹3.5 vs ±₹4.3, 7-day ±₹19 vs ±₹24, 14-day ±₹29 vs ±₹37 (~19% better).
// The models served before were less accurate than "no change" in live checks.
//
// Labels come from the live scorecard (cautionFromScorecard). Until the served
// method has 30 live scored forecasts, the card shows its sealed-test record
// (sealedRecord) instead. These static values are the fallback when the
// scorecard is unavailable.
export const HORIZON_CAUTION = {
  '1d': {
    level: 'caution',
    badge: 'Indicative',
    note: 'Live accuracy unavailable right now. NECC rates stay unchanged on most days; treat as a guide.',
  },
  '7d': {
    level: 'caution',
    badge: 'Indicative',
    note: 'Live accuracy unavailable right now. Treat as a guide.',
  },
  '14d': {
    level: 'caution',
    badge: 'Indicative',
    note: 'Live accuracy unavailable right now. Two weeks ahead is uncertain; treat as a guide.',
  },
};

const H_LABEL = { '1d': '1-day', '7d': '7-day', '14d': '14-day' };

const MIN_N = 30;

// Track record of the method served NOW for one horizon: its last 90 days when
// it has >= 30 scored forecasts there (matches the scorecard table, which shows
// 90 days), else its all-time record if that has >= 30, else null ("no track
// record yet"). Old methods never count, so a method change starts fresh.
// Review fix 2026-11-29: labels used the all-time record and could contradict
// the 90-day table on the same page; the 14-day card showed old methods' error.
export function currentMethodRecord(scorecard, h) {
  const w = scorecard?.hyderabad?.[h];
  if (!w) return null;
  const recent = w.current_method_last_90d;
  if (recent?.n >= MIN_N && recent.verdict) return { ...recent, window: 'last 90 days' };
  const all = w.current_method_only;
  if (all?.n >= MIN_N && all.verdict) return { ...all, window: 'all time' };
  return null;
}

// Sealed-test record of the method served NOW, shown while it has no live
// record (currentMethodRecord is null). null if the method was not decided by
// a sealed test.
export function sealedRecord(scorecard, h) {
  const st = scorecard?.hyderabad?.[h]?.sealed_test;
  if (!st || st.verdict !== 'pass' || !(st.mae > 0) || !(st.no_change_mae > 0)) return null;
  return st;
}

// Build the label map from the live scorecard (currentMethodRecord above).
//   beats_no_change      -> no label
//   level_with_no_change -> Indicative
//   worse_than_no_change -> Indicative (1d/7d) / Experimental (14d)
//   insufficient_data    -> static fallback above
export function cautionFromScorecard(scorecard) {
  const out = { ...HORIZON_CAUTION };
  const hyd = scorecard?.hyderabad;
  if (!hyd) return out;
  for (const h of Object.keys(H_LABEL)) {
    const s = currentMethodRecord(scorecard, h);
    if (!s || s.verdict === 'insufficient_data') {
      const st = sealedRecord(scorecard, h);
      if (st) {
        const pct = Math.round((1 - st.ratio) * 100);
        out[h] = {
          level: 'new',
          badge: 'New model',
          note: `New model. In a sealed test on Jan 2025 – Nov 2026 (data it never saw), its ${H_LABEL[h]} forecasts had typical error ±₹${st.mae.toFixed(1)} vs ±₹${st.no_change_mae.toFixed(1)} for assuming no change (${pct}% better). Its live record starts 29 Nov 2026.`,
        };
      }
      continue;
    }
    const basis = `${s.window === 'last 90 days' ? 'Over the last 90 days' : 'Since it was introduced'}, ${s.n} scored ${H_LABEL[h]} forecasts had typical error ±₹${Math.round(s.mae)} vs ±₹${Math.round(s.no_change_mae)} for assuming no change.`;
    if (s.verdict === 'beats_no_change') {
      out[h] = null;
    } else if (s.verdict === 'level_with_no_change') {
      out[h] = { level: 'caution', badge: 'Indicative', note: `About as accurate as assuming no change. ${basis}` };
    } else {
      out[h] = {
        level: h === '14d' ? 'experimental' : 'caution',
        badge: h === '14d' ? 'Experimental' : 'Indicative',
        note: `Less accurate than assuming no change in live checks. ${basis}`,
      };
    }
  }
  return out;
}

// Live record of the bullish / bearish / neutral direction signal (EggSight scorecard
// "signal" block, added 2026-11-30): a call is right if the Hyderabad price moved more than
// the threshold (Rs 10 per 100 eggs) that way 7 days later. Null until the scorecard has it.
export function signalRecord(scorecard) {
  const s = scorecard?.signal?.['7d'];
  const all = s?.all;
  if (!all?.calls || !all.n) return null;
  const recent = s.last_90d?.calls;
  const neutral = all.neutral || { n: 0, right: 0 };
  return {
    since: all.since,
    threshold: scorecard.signal.threshold_rs,
    calls: all.calls,
    recent: recent && recent.n ? recent : null,
    neutralMovedPct: neutral.n ? Math.round(((neutral.n - neutral.right) / neutral.n) * 100) : null,
    neutralN: neutral.n,
  };
}

export function signalRecordText(rec) {
  if (!rec) return null;
  const since = new Date(rec.since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const parts = [`Since ${since}: ${rec.calls.right} of ${rec.calls.n} bullish/bearish calls were right after 7 days`
    + (rec.calls.wrong_direction ? ` (${rec.calls.wrong_direction} went the wrong way)` : '')];
  if (rec.recent) parts.push(`last 90 days ${rec.recent.right} of ${rec.recent.n}`);
  let text = parts.join('; ') + '.';
  if (rec.neutralMovedPct != null) {
    text += ` After a neutral signal the price still moved more than ₹${rec.threshold} within 7 days ${rec.neutralMovedPct}% of the time.`;
  }
  return text;
}
