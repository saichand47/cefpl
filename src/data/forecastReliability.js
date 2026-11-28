// Per-horizon reliability flags for the EggSight forecast display.
//
// Basis: live scoring of every archived Hyderabad forecast, 2026-06-07 ..
// 2026-11-26 (~150 per horizon), against a "no change" baseline (today's price
// carried forward). Error ratio model / no-change:
//   1-day  1.37  — NECC rates are unchanged on ~58% of days, but the model
//                  predicts a small move every day
//   7-day  1.08  — roughly level with no change
//   14-day ~1.0  — since 2026-11-28 the served value is the average of the ML
//                  model and no change, the most robust option in that
//                  window; nothing tested reliably beat no change at 14 days
// 80% ranges held the actual price only 46–79% of the time.
//
// Since 2026-11-28 the labels are normally derived from the live scorecard
// (cautionFromScorecard below, fed by EggSight's /scorecard). These static
// values are the fallback when the scorecard is unavailable, and are used for
// a horizon whose current method has fewer than 30 scored forecasts.
export const HORIZON_CAUTION = {
  '1d': {
    level: 'caution',
    badge: 'Indicative',
    note: 'NECC rates stay unchanged on most days; recently this estimate was less accurate than assuming no change.',
  },
  '7d': {
    level: 'caution',
    badge: 'Indicative',
    note: 'Recently about as accurate as assuming no price change. Treat as a rough guide.',
  },
  '14d': {
    level: 'experimental',
    badge: 'Experimental',
    note: 'Blends the model with today’s price. At 14 days no method has reliably beaten assuming no change — use for direction only.',
  },
};

const H_LABEL = { '1d': '1-day', '7d': '7-day', '14d': '14-day' };

// Build the label map from the live scorecard. Uses only forecasts made with
// the method served now (`current_method_only`), so a method change starts a
// fresh track record instead of inheriting the old method's results.
//   beats_no_change      -> no label
//   level_with_no_change -> Indicative
//   worse_than_no_change -> Indicative (1d/7d) / Experimental (14d)
//   insufficient_data    -> static fallback above
export function cautionFromScorecard(scorecard) {
  const out = { ...HORIZON_CAUTION };
  const hyd = scorecard?.hyderabad;
  if (!hyd) return out;
  for (const h of Object.keys(H_LABEL)) {
    const s = hyd[h]?.current_method_only;
    if (!s?.verdict || s.verdict === 'insufficient_data') continue;
    const basis = `Across ${s.n} scored ${H_LABEL[h]} forecasts, typical error ±₹${Math.round(s.mae)} vs ±₹${Math.round(s.no_change_mae)} for assuming no change.`;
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
