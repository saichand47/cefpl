import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link, useOutletContext } from 'react-router-dom';
import { ChevronRight, ArrowRight } from 'lucide-react';
import { modulesData } from '../data/modules';
import { useHorizonCaution, useScorecard } from '../lib/useScorecard';
import { signalRecord, signalRecordText } from '../data/forecastReliability';
import { EGGSIGHT_READ_BASE, changeFromPreviousRate } from '../lib/eggsightApi';

const MotionDiv = motion.div;
// Reads go through the Vercel CDN relay in production (see src/lib/eggsightApi.js).
const API_BASE = EGGSIGHT_READ_BASE;

const fmt = (n) => (n == null ? '--' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 }));
const sign = (n) => (n == null ? '--' : `${n >= 0 ? '+' : '−'}${Math.abs(Number(n)).toFixed(1)}`);
const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const deltaColor = (n) => (n > 0 ? 'text-positive-strong' : n < 0 ? 'text-negative' : 'text-text-muted');

const SIGNAL_PILL = {
  bullish: { label: 'Bullish', cls: 'bg-accent/10 text-positive-strong' },
  bearish: { label: 'Bearish', cls: 'bg-negative/10 text-negative' },
  neutral: { label: 'No strong call', cls: 'bg-neutral-100 text-text-muted' },
};

/* ── Live instrument card: ink history + dashed green forecast continuation ── */
function InstrumentCard() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const caution = useHorizonCaution();
  const scorecard = useScorecard();

  useEffect(() => {
    fetch(`${API_BASE}/forecast`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d ? setData(d) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);
  const sigText = signalRecordText(signalRecord(scorecard, data?.signal_method ?? null));

  const chart = useMemo(() => {
    const hist = data?.history?.slice(-30);
    if (!hist || hist.length < 2) return null;
    // x follows the calendar, so the 1-, 7- and 14-day forecasts sit 1, 7 and 14 days right of
    // today (spacing them one step apart, like daily rates, made the outlook look far steeper)
    const day = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / 864e5;
    const pts = hist.map((d) => ({ t: day(d.date), v: Number(d.price) }));
    const last = pts[pts.length - 1];
    const fc = [['1_day', 1], ['7_day', 7], ['14_day', 14]]
      .map(([k, h]) => [data.forecast?.[k], h])
      .filter(([f]) => f?.price != null)
      .map(([f, h]) => ({ t: f.target_date ? day(f.target_date) : last.t + h, v: Number(f.price) }));
    const all = [...pts, ...fc];
    const vs = all.map((p) => p.v);
    const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
    const t0 = pts[0].t, tSpan = (all[all.length - 1].t - t0) || 1;
    const W = 100, H = 100;
    const xy = (p) => [((p.t - t0) / tSpan) * W, H - 6 - ((p.v - min) / span) * (H - 12)];
    const line = (ps) => ps.map((p, i) => {
      const [x, y] = xy(p);
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join('');
    const histLine = line(pts);
    const fcLine = fc.length ? line([last, ...fc]) : null;
    const area = `${histLine}L${xy(last)[0].toFixed(1)},${H}L0,${H}Z`;
    const end = xy(fc.length ? fc[fc.length - 1] : last);
    return { histLine, fcLine, area, end };
  }, [data]);

  // Change since the previous published NECC rate (never the model's forecast change)
  const delta = useMemo(() => changeFromPreviousRate(data), [data]);

  if (failed) return null;

  if (!data) {
    return (
      <div className="rounded-modal border border-border bg-white p-6 shadow-airtable">
        <div className="h-4 w-40 animate-pulse rounded bg-neutral-100" />
        <div className="mt-4 h-10 w-32 animate-pulse rounded bg-neutral-100" />
        <div className="mt-4 h-24 animate-pulse rounded bg-neutral-100" />
        <div className="mt-4 h-10 animate-pulse rounded bg-neutral-100" />
      </div>
    );
  }

  const deltaPct = delta != null && data.current_price ? (delta / (Number(data.current_price) - delta)) * 100 : null;
  const pill = SIGNAL_PILL[data.signal] || SIGNAL_PILL.neutral;
  const horizons = [
    { k: '1-day', d: data.forecast?.['1_day'], caution: caution['1d'] },
    { k: '7-day', d: data.forecast?.['7_day'], caution: caution['7d'] },
    { k: '14-day', d: data.forecast?.['14_day'], caution: caution['14d'] },
  ];

  return (
    <div className="overflow-hidden rounded-modal border border-border bg-white shadow-airtable">
      <div className="flex items-center justify-between border-b border-border px-6 py-3.5">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[15px] font-bold text-text-main">Hyderabad</span>
          <span className="num text-[11px] text-text-muted">NECC · ₹/100 eggs</span>
        </div>
        <span className="micro-label flex items-center gap-1.5 rounded-pill bg-accent/10 px-2.5 py-1 text-[9.5px] text-positive-strong">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60"></span>
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
          </span>
          Live
        </span>
      </div>

      <div className="px-6 pt-5">
        <p className="micro-label text-[10px] text-text-muted">Current rate</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <span className="num text-[34px] font-semibold leading-none text-text-main">₹{fmt(data.current_price)}</span>
          {delta != null && (
            <span className={`num text-[14px] font-semibold ${deltaColor(delta)}`}>
              {delta > 0 ? '▲' : delta < 0 ? '▼' : '—'} {Math.abs(delta).toFixed(1)}
              {deltaPct != null && ` (${Math.abs(deltaPct).toFixed(1)}%)`}
            </span>
          )}
          <span className={`micro-label rounded-pill px-2.5 py-1 text-[9.5px] ${pill.cls}`} title={sigText || undefined}>{pill.label}</span>
        </div>

        {chart && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-4 h-24 w-full">
            {/* Drawn on by a clip that sweeps left to right. The pathLength dash sweep (.draw-on)
                stops partway on this stretched chart, which left the latest prices undrawn. */}
            <defs>
              <clipPath id="hero-history-sweep">
                <rect className="sweep-in" x="0" y="0" width="100" height="100" />
              </clipPath>
            </defs>
            <path d={chart.area} fill="rgba(27,25,21,0.05)" />
            <path
              d={chart.histLine} clipPath="url(#hero-history-sweep)"
              fill="none" stroke="#1b1915" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
            />
            {chart.fcLine && (
              <path
                d={chart.fcLine} fill="none" stroke="#059669" strokeWidth="1.6"
                strokeDasharray="4 3" vectorEffect="non-scaling-stroke"
              />
            )}
            <circle cx={chart.end[0]} cy={chart.end[1]} r="2.2" fill="#059669" />
          </svg>
        )}

        <div className="mt-4 grid grid-cols-3 divide-x divide-border border-t border-border">
          {horizons.map(({ k, d, caution }) => (
            <div key={k} className="px-3 py-2.5 first:pl-0 last:pr-0" title={caution?.note}>
              <p className="micro-label text-[10px] text-text-muted">
                {k}
                {caution && <span className={`ml-1 align-middle text-[8px] ${caution.level === 'new' ? 'text-emerald-700' : 'text-amber-600'}`}>{caution.level === 'experimental' ? 'EXP' : caution.level === 'new' ? 'NEW' : 'IND'}</span>}
              </p>
              <p className="num mt-0.5 text-[15px] font-semibold text-text-main">₹{fmt(d?.price)}</p>
              <p className={`num text-[11.5px] font-medium ${deltaColor(d?.change)}`}>{sign(d?.change)}</p>
            </div>
          ))}
        </div>

        <div className="num flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-3 text-[10px] text-text-muted">
          <span>SOURCE: NECC{data.date ? ` · RATES AS OF ${fmtDay(data.date).toUpperCase()}` : ''}</span>
          <span>FORECASTS ARE INDICATIVE</span>
        </div>
      </div>

      <Link
        to="/forecast"
        className="group flex items-center justify-between border-t border-border bg-bg-alt px-6 py-3 text-[13.5px] font-semibold text-accent transition-colors hover:bg-accent/[0.06]"
      >
        Open full forecast &amp; market context
        <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}

/* ── Trust strip: source, cadence, accuracy, access ─────────────────── */
function TrustStrip() {
  const items = [
    { label: 'Data source', value: 'Official NECC rates', desc: 'Every zone, from NECC’s own daily rate sheets, corrected whenever NECC revises a rate.' },
    { label: 'Update cadence', value: 'Twice a day', desc: 'Usually by late morning and again in the evening (IST); each page shows the date of the rates it uses.' },
    { label: 'Coverage', value: 'Every NECC zone · since 2009', desc: 'The forecast model is trained on every zone’s published rates since 2009.' },
    { label: 'Access', value: 'Built for CEFPL operations', desc: 'Portal access is restricted to authorized CEFPL team members.' },
  ];
  return (
    <section className="border-b border-border bg-bg-alt px-6">
      <div className="mx-auto grid max-w-7xl divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {items.map((it) => (
          <div key={it.label} className="py-6 sm:px-6 first:lg:pl-0 last:lg:pr-0">
            <p className="micro-label text-[10px] text-text-muted">{it.label}</p>
            <p className="mt-1.5 text-[15px] font-bold text-text-main">{it.value}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">{it.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Platform modules: hairline-divided grid, honest LIVE / COMING SOON ── */
function ModuleRow({ mod }) {
  const inner = (
    <>
      <span className="num w-7 shrink-0 pt-0.5 text-[12px] font-medium text-text-muted">{mod.num}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-[16px] font-semibold text-text-main">{mod.title}</h3>
          <span className="micro-label rounded-chip bg-neutral-100 px-1.5 py-0.5 text-[9.5px] text-text-muted">
            {mod.tag}
          </span>
        </div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-text-muted">{mod.desc}</p>
        <p className="micro-label mt-2.5 flex items-center gap-1.5 text-[10px]">
          {mod.live ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span className="text-positive-strong">Live</span>
            </>
          ) : (
            <span className="text-text-muted">Coming soon</span>
          )}
        </p>
      </div>
      {mod.live && (
        <ChevronRight size={16} className="mt-1 shrink-0 text-border transition-colors group-hover:text-accent" />
      )}
    </>
  );

  if (mod.live) {
    return (
      <Link to={mod.href} className="group flex items-start gap-4 bg-white p-6 transition-colors hover:bg-accent/[0.04]">
        {inner}
      </Link>
    );
  }
  return <div className="flex items-start gap-4 bg-bg-alt p-6">{inner}</div>;
}

export default function LandingPage() {
  useOutletContext(); // layout owns auth state
  const reduceMotion = useReducedMotion();

  const slideUp = {
    hidden: { opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 12 },
    visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } },
  };

  // Hero is above the fold: keep content fully opaque and only slide it, so a
  // slow first paint never shows a blank/greyed-out headline before the
  // animation runs.
  const heroContainer = {
    hidden: {},
    visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.06 } },
  };
  const heroItem = {
    hidden: { opacity: 1, y: reduceMotion ? 0 : 12 },
    visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } },
  };

  const liveCount = modulesData.filter((m) => m.live).length;

  return (
    <>
      {/* HERO */}
      <section className="relative border-b border-border bg-white px-6 pb-16 pt-14 md:pt-16">
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
          <MotionDiv initial="hidden" animate="visible" variants={heroContainer} className="space-y-6">
            <MotionDiv variants={heroItem}>
              <p className="micro-label flex items-center gap-2.5 text-[11px] text-accent">
                <span className="h-px w-5 bg-accent" />
                EggSight · Market Intelligence
              </p>
            </MotionDiv>
            <MotionDiv variants={heroItem}>
              <h1 className="text-display text-[38px] font-bold leading-[1.06] md:text-[47px]">
                Sell smarter with live NECC rates and a short-term price outlook.
              </h1>
            </MotionDiv>
            <MotionDiv variants={heroItem}>
              <p className="text-body max-w-[470px] text-[17px] leading-relaxed text-text-muted">
                EggSight pairs NECC rates for every zone with machine-learning forecasts
                and feed-cost tracking — so Chatrapati Egg Farms decides on data, not instinct.
              </p>
            </MotionDiv>
            <MotionDiv variants={heroItem}>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/forecast"
                  className="inline-block rounded-card bg-accent px-7 py-3.5 text-[15.5px] font-semibold text-white shadow-airtable transition-all duration-150 hover:-translate-y-0.5 hover:bg-accent-hover active:scale-[0.97]"
                >
                  View live forecast
                </Link>
                <Link
                  to="/app"
                  className="inline-block rounded-card border border-border bg-white px-7 py-3.5 text-[15.5px] font-semibold text-text-main transition-all duration-150 hover:-translate-y-0.5 hover:shadow-airtable active:scale-[0.97]"
                >
                  Open Portal
                </Link>
              </div>
            </MotionDiv>
            <MotionDiv variants={heroItem}>
              <p className="num flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-text-muted">
                <span>Every NECC zone</span>
                <span className="text-border">·</span>
                <span>Updated twice a day</span>
                <span className="text-border">·</span>
                <span>Price history since 2009</span>
              </p>
            </MotionDiv>
          </MotionDiv>

          <MotionDiv
            initial={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30, delay: 0.15 }}
          >
            <InstrumentCard />
          </MotionDiv>
        </div>
      </section>

      {/* TRUST STRIP */}
      <TrustStrip />

      {/* PLATFORM MODULES */}
      <section id="platform" className="relative flex-1 scroll-mt-24 bg-white px-6 py-20">
        <div className="mx-auto max-w-5xl">
          <MotionDiv
            initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-50px' }} variants={slideUp}
            className="mb-10 flex flex-wrap items-end justify-between gap-4"
          >
            <div className="space-y-3">
              <p className="micro-label text-[11px] text-accent">The platform</p>
              <h2 className="text-display text-[32px] font-bold md:text-[38px]">Six modules, one operating picture</h2>
              <p className="text-body text-[16px] text-text-muted">
                Operations, health, feed, and markets — captured once and connected end to end.
              </p>
            </div>
            <p className="micro-label text-[11px] text-text-muted">
              {String(liveCount).padStart(2, '0')} live · {String(modulesData.length - liveCount).padStart(2, '0')} in build
            </p>
          </MotionDiv>

          <MotionDiv
            initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-50px' }} variants={slideUp}
            className="grid overflow-hidden border border-border sm:grid-cols-2"
          >
            {modulesData.map((mod) => (
              <div key={mod.id} className="-mb-px -mr-px border-b border-r border-border">
                <ModuleRow mod={mod} />
              </div>
            ))}
          </MotionDiv>
        </div>
      </section>
    </>
  );
}
