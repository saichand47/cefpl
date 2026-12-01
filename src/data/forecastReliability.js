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
// Signal method family: "forecast_7d" (since 1 Dec 2026) or the older direction model.
const signalFamily = (method) => (method === 'forecast_7d' ? 'forecast_7d' : 'classifier');

// `apiMethod` (the signal_method the API or pipeline reports for the signal on screen): when it
// is given and differs from the method the scorecard describes, there is no record to show; the
// scorecard is rebuilt only on the daily run, so right after a method change the two disagree.
export function signalRecord(scorecard, apiMethod) {
  if (apiMethod !== undefined && signalFamily(apiMethod) !== signalFamily(scorecard?.signal?.current_method)) return null;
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

const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// How the signal is made since 1 Dec 2026 (EggSight scorecard signal.current_method
// "forecast_7d"), with the record of the direction model it replaced (signal.by_method.classifier,
// still logged as a shadow). Null while the old model is still the one served.
export function signalMethodNote(scorecard, apiMethod) {
  if (apiMethod !== 'forecast_7d') return null;
  const sig = scorecard?.signal || {};
  const thr = sig.threshold_rs ?? 10;
  const since = sig.current_method === 'forecast_7d' ? sig.current_method_since : null;
  let text = `Read off the 7-day forecast${since ? ` since ${fmtDay(since)}` : ''}: `
    + `bullish or bearish when it is more than ₹${thr} above or below today’s price.`;
  // the old model's record: its own block once the scorecard has one, else (scorecard not yet
  // rebuilt after the switch) the signal record, which still describes the old model
  const old = sig.by_method?.classifier?.['7d']
    ?? (signalFamily(sig.current_method) === 'classifier' ? sig['7d']?.all : null);
  if (old?.calls?.n) {
    const moved = old.neutral?.n ? Math.round(((old.neutral.n - old.neutral.right) / old.neutral.n) * 100) : null;
    text += ` It replaced a separate direction model, right on ${old.calls.right} of its ${old.calls.n} bullish/bearish calls`
      + (moved != null ? ` but neutral on ${old.neutral.n} days, after ${moved}% of which the price still moved more than ₹${thr}.` : '.');
  }
  return text;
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
