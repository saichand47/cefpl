import { useEffect, useState } from 'react';
import { EGGSIGHT_READ_BASE } from './eggsightApi';
import { cautionFromScorecard } from '../data/forecastReliability';

// Live EggSight scorecard (every archived forecast vs "no change"), generated
// daily by the EggSight GitHub Action and served at /scorecard. Fetched once
// per page load and shared by every component that asks for it.
let request = null;

function loadScorecard() {
  if (!request) {
    request = fetch(`${EGGSIGHT_READ_BASE}/scorecard`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((s) => {
        if (!s) request = null; // don't remember a failure: retry on the next page view
        return s;
      });
  }
  return request;
}

export function useScorecard() {
  const [scorecard, setScorecard] = useState(null);
  useEffect(() => {
    let active = true;
    loadScorecard().then((s) => { if (active) setScorecard(s); });
    return () => { active = false; };
  }, []);
  return scorecard;
}

// Reliability labels per horizon: from the live scorecard when it is
// available, otherwise the static fallback in forecastReliability.js.
export function useHorizonCaution() {
  return cautionFromScorecard(useScorecard());
}
