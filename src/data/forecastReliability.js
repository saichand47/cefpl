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
// Review after each EggSight model change; clear a flag only once live scoring
// shows that horizon beating no change over at least 30 forecasts.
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
