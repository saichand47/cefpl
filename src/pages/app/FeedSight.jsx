import React from 'react';
import { Link } from 'react-router-dom';
import MandiPrices from './MandiPrices';
import BuyingWatch from './BuyingWatch';

/* FeedSight — mandi prices for CEFPL's feed ingredients (maize, soybean).
   Internal CEFPL portal page.

   Since 2026-11-28 this page publishes NO price forecasts:
   - Maize: the candidate model failed its one-time, pre-registered test on
     Jan–Nov 2026 (FeedSight repo: reports/task8_sealed_result.json). It beat
     "no change" by ~2% at one week but consistently under-predicted the 2026
     price rise, and was worse than no change in Andhra Pradesh and at 4 weeks.
   - Soybean: no model has beaten "no change" in live or backtest scoring.
   The previous forecast table (v1.2, last batch July 2026) is retired; its
   code is in git history and its track record stays on the Forecast History
   page. Forecasts return only when a model passes a new sealed test.

   Since 2026-11-29: two candidates (v2, and the v3 challenger aimed at what CEFPL buys:
   maize in TG/KA/MP/AP and soymeal) are in a pre-registered LIVE test (FeedSight repo
   live/, sealed/). Verdicts from about mid-February 2027. Until a group passes, this page
   shows prices only (BuyingWatch: soymeal + maize in the buying states). */

export default function FeedSight() {
  return (
    <div className="mx-auto max-w-[1240px] space-y-4">
      <div className="rounded-panel border border-line bg-white px-5 py-4">
        <h1 className="text-[15px] font-bold text-text-main">No reliable price outlook right now</h1>
        <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-text-secondary">
          We only publish a forecast once it has beaten simply assuming today&apos;s price holds, on data the model
          had never seen. At the moment neither crop has one that passes:
        </p>
        <ul className="mt-2.5 max-w-3xl space-y-1.5 text-[12.5px] leading-relaxed text-text-secondary">
          <li>
            <b className="text-text-main">Maize</b> — our latest model was tested on January–November 2026 before release
            and did not pass. It was about 2% better than &ldquo;no change&rdquo; for next week overall, but it kept
            expecting prices to fall while they rose, and it was worse than &ldquo;no change&rdquo; over four weeks and in
            Andhra Pradesh.
          </li>
          <li>
            <b className="text-text-main">Soybean</b> — no model has yet beaten &ldquo;no change&rdquo;, so none is published.
          </li>
        </ul>
        <p className="mt-2.5 max-w-3xl text-[12px] leading-relaxed text-text-muted">
          Use the current prices below as your reference. New models for maize, soybean and soymeal are now being tested
          live: each week they record their forecasts before the prices are known, and they are scored against what
          actually happened. Only a model that passes will be published here, from about mid-February 2027 (soymeal
          from late March). The July 2026 forecasts have been retired; their track record is on the{' '}
          <Link to="/app/feedsight/accuracy" className="font-semibold text-accent hover:underline">Forecast History</Link> page.
        </p>
      </div>

      <BuyingWatch />

      <MandiPrices />
    </div>
  );
}
