import React from 'react';
import MandiPrices from './MandiPrices';
import BuyingWatch from './BuyingWatch';
import FeedOutlook from './FeedOutlook';

/* FeedSight — mandi prices for CEFPL's feed ingredients (maize, soybean, soymeal).
   Internal CEFPL portal page.

   A price forecast appears here only when its model has passed a pre-registered LIVE test
   (FeedSight repo: live/, sealed/live_decision_protocol.json): each week the models record their
   forecasts before the prices are known, and each target is decided once, at a pre-set number of
   scored weeks (from 9 Feb 2027; 4-week targets from 2 Mar; soymeal from 13 Apr). The weekly
   FeedSight job mirrors the decisions into Supabase feedsight_outlook (FeedOutlook.jsx): a passing
   model's forecast shows here by itself, and is taken down if it later falls behind "no change".
   Until then this page shows prices only (BuyingWatch: soymeal + maize in the buying states).

   History: since 2026-11-28 no forecasts had been published. The maize model failed its one-time
   sealed test on Jan–Nov 2026 (reports/task8_sealed_result.json), no soybean model had beaten
   "no change", and the July 2026 v1.2 forecasts were retired (track record on Forecast History). */

export default function FeedSight() {
  return (
    <div className="mx-auto max-w-[1240px] space-y-4">
      <FeedOutlook />

      <BuyingWatch />

      <MandiPrices />
    </div>
  );
}
