// EggSight API base URLs.
//
// EGGSIGHT_API_BASE — the Render service directly (api.cefpl.in). Use for
//   anything that must not be cached (e.g. POST /analyst).
//
// EGGSIGHT_READ_BASE — read-only GETs. In production this goes through the
//   Vercel CDN relay at /api/eggsight (api/eggsight.js), which serves the last
//   good response instantly and refreshes it in the background. The Render
//   free tier sleeps when idle and takes ~50s to wake; data only changes twice
//   a day, so visitors should never wait on that. In local dev there is no
//   /api, so reads go straight to the API.
export const EGGSIGHT_API_BASE = import.meta.env.VITE_EGGSIGHT_API_URL || 'http://localhost:8000';

export const EGGSIGHT_READ_BASE = import.meta.env.PROD ? '/api/eggsight' : EGGSIGHT_API_BASE;
