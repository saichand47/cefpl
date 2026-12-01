import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, Navigate, Link, useNavigate } from 'react-router-dom';
import { LogOut, Command, Menu, X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { EGGSIGHT_READ_BASE } from '../../lib/eggsightApi';
import { useFeedReference } from '../../lib/feedReference';

// Reads go through the Vercel CDN relay in production (see src/lib/eggsightApi.js).
const API_BASE = EGGSIGHT_READ_BASE;

function useProfile(user) {
  const [profile, setProfile] = useState(null);
  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    supabase.from('profiles').select('role, email').eq('id', user.id).single()
      .then(({ data }) => { if (active) setProfile(data || { role: 'supervisor', email: user.email }); });
    return () => { active = false; };
  }, [user]);
  return profile;
}

/* ── Market Pulse ribbon: dark ink strip, mono ticker crawl, LIVE ping ── */
function MarketPulse() {
  const [items, setItems] = useState(null);
  const [asOf, setAsOf] = useState(null);
  const feed = useFeedReference();
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`${API_BASE}/forecast/full`).then((r) => r.json()).catch(() => null),
      fetch(`${API_BASE}/latest`).then((r) => r.json()).catch(() => null),
    ]).then(([fc, latest]) => {
      if (!active) return;
      if (fc?.forecast_date) setAsOf(fc.forecast_date);
      const out = [];
      const arrow = (v) => (v > 0 ? { a: '▲', c: 'text-positive' } : v < 0 ? { a: '▼', c: 'text-negative' } : { a: '—', c: 'text-text-muted' });
      const hyd = latest?.zones?.find((z) => z.zone === 'Hyderabad');
      if (hyd) out.push({ label: 'NECC HYD', value: `₹${hyd.price.toFixed(0)}`, delta: hyd.change_1d, ...arrow(hyd.change_1d) });
      for (const zn of ['Barwala', 'Namakkal', 'Mumbai (CC)', 'Delhi (CC)']) {
        const z = latest?.zones?.find((x) => x.zone === zn);
        if (z) out.push({ label: zn.replace(' (CC)', ''), value: `₹${z.price.toFixed(0)}`, delta: z.change_1d, ...arrow(z.change_1d) });
      }
      if (fc?.signal) out.push({ label: '7D OUTLOOK', value: fc.signal.toUpperCase(), a: '', c: fc.signal === 'bullish' ? 'text-positive' : fc.signal === 'bearish' ? 'text-negative' : 'text-text-muted' });
      setItems(out);
    });
    return () => { active = false; };
  }, []);
  // feed prices for what CEFPL buys (FeedSight, weekly): maize in the buying states, Indore soymeal
  const feedItems = feed ? [
    feed.maize && { label: 'MAIZE MANDI', value: `₹${feed.maize.rsKg.toFixed(1)}/kg`, a: '', c: 'text-text-muted' },
    feed.soymeal && { label: feed.soymeal.estimate ? 'SOYMEAL (EST.)' : 'SOYMEAL', value: `₹${feed.soymeal.rsKg.toFixed(1)}/kg`, a: '', c: 'text-text-muted' },
  ].filter(Boolean) : [];
  const all = items ? [...items, ...feedItems] : null;

  const entry = (it, dup) => (
    <span key={`${it.label}${dup ? '-b' : ''}`} className="mr-6 inline-flex items-center gap-1.5">
      <span className="font-semibold text-text-muted">{it.label}</span>
      <span className="font-semibold text-text-main">{it.value}</span>
      {it.delta != null && <span className={it.c}>{it.a}{Math.abs(it.delta).toFixed(1)}</span>}
    </span>
  );

  return (
    <div className="ticker-viewport num sticky top-0 z-30 flex h-8 items-stretch overflow-hidden border-b border-border bg-bg-alt text-[11px]">
      <span className="micro-label z-10 flex shrink-0 items-center gap-2 border-r border-border bg-bg-alt pl-4 pr-4 text-[9.5px] text-text-muted">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive opacity-50"></span>
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-positive"></span>
        </span>
        Live
      </span>
      <div className="flex flex-1 items-center overflow-hidden">
        {all ? (
          <div className="ticker-track items-center whitespace-nowrap pl-6">
            {all.map((it) => entry(it, false))}
            {all.map((it) => entry(it, true))}
          </div>
        ) : (
          <span className="pl-6 text-text-muted">Loading market data…</span>
        )}
      </div>
      <span className="micro-label z-10 hidden shrink-0 items-center border-l border-border bg-bg-alt pl-4 pr-4 text-[9.5px] text-text-muted sm:flex">
        {asOf ? `NECC AS OF ${new Date(asOf).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase()}` : 'NECC'}
      </span>
    </div>
  );
}

/* ── Command palette (Cmd/Ctrl+K) ────────────────────────────────── */
function CommandPalette({ open, setOpen }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [zones, setZones] = useState([]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (open && !zones.length) {
      fetch(`${API_BASE}/zones`).then((r) => r.json()).then((d) => setZones(d.zones || [])).catch(() => {});
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = useMemo(() => {
    const base = [
      { label: 'Go to Dashboard', hint: 'Market Intelligence', run: () => navigate('/app') },
      { label: 'Go to Feed Costs', hint: 'Operations', run: () => navigate('/app/raw-materials') },
      { label: 'Open AI Market Analyst', hint: 'Analysis', run: () => navigate('/app/analyst') },
      { label: 'Open public forecast page', hint: 'cefpl.in/forecast', run: () => navigate('/forecast') },
      { label: 'Open API documentation', hint: 'api.cefpl.in', run: () => window.open('https://api.cefpl.in/docs', '_blank') },
      ...zones.map((z) => ({ label: `Zone: ${z}`, hint: 'filter dashboard table', run: () => navigate(`/app?q=${encodeURIComponent(z)}`) })),
    ];
    const needle = q.toLowerCase();
    return needle ? base.filter((a) => a.label.toLowerCase().includes(needle)) : base.slice(0, 8);
  }, [q, zones, navigate]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center bg-ink/40 pt-[18vh]" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg overflow-hidden rounded-modal border border-white/15 bg-ink shadow-[var(--shadow-modal)]" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, actions.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === 'Enter' && actions[idx]) { actions[idx].run(); setOpen(false); }
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="Search pages, zones, actions…"
          className="w-full border-b border-white/10 bg-transparent px-4 py-3 text-[14px] text-white placeholder-white/35 outline-none"
        />
        <div className="max-h-72 overflow-y-auto py-1">
          {actions.map((a, i) => (
            <button
              key={a.label} onMouseEnter={() => setIdx(i)}
              onClick={() => { a.run(); setOpen(false); }}
              className={`flex w-full items-center justify-between px-4 py-2 text-left text-[13px] ${i === idx ? 'bg-white/10 text-white' : 'text-white/65'}`}
            >
              <span>{a.label}</span>
              <span className="num text-[10.5px] text-white/35">{a.hint}</span>
            </button>
          ))}
          {!actions.length && <p className="px-4 py-6 text-center text-[13px] text-white/35">No matches</p>}
        </div>
      </div>
    </div>
  );
}

/* ── Shell ───────────────────────────────────────────────────────── */
const NAV_GROUPS = [
  { heading: 'Market Intelligence', items: [{ to: '/app', end: true, label: 'Dashboard' }] },
  { heading: 'Commodities', items: [{ to: '/app/feedsight', end: true, label: 'Mandi Prices (FeedSight)' }, { to: '/app/feedsight/accuracy', label: 'Forecast History' }] },
  { heading: 'Operations', items: [{ to: '/app/raw-materials', label: 'Feed Costs' }] },
  { heading: 'Analysis', items: [{ to: '/app/analyst', label: 'AI Market Analyst' }] },
];

export default function AppShell({ user, loading, handleLogout }) {
  const profile = useProfile(user);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);       // phones: the sidebar slides in

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-white text-sm text-text-muted">Loading…</div>;
  }
  if (!user) return <Navigate to="/" replace />;

  return (
    <div className="portal flex min-h-screen flex-col bg-portal-bg font-sans text-text-main">
      <MarketPulse />
      <CommandPalette key={paletteOpen ? 'open' : 'closed'} open={paletteOpen} setOpen={setPaletteOpen} />
      <div className="flex flex-1">
        {navOpen && <div className="fixed inset-0 top-8 z-30 bg-ink/30 md:hidden" onClick={() => setNavOpen(false)} />}
        <aside className={`fixed bottom-0 left-0 top-8 z-40 flex w-52 flex-col border-r border-line bg-white transition-transform md:z-20 md:translate-x-0 ${navOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'}`}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <Link to="/" className="flex items-center gap-2">
              <span className="text-[14px] font-bold tracking-tight">EggSight</span>
              <span className="micro-label rounded-chip bg-neutral-100 px-1.5 py-0.5 text-[9px] text-text-muted">Terminal</span>
            </Link>
            <button onClick={() => setNavOpen(false)} className="cursor-pointer text-text-muted md:hidden" aria-label="Close menu"><X size={16} /></button>
          </div>

          <button
            onClick={() => setPaletteOpen(true)}
            className="mx-3 mt-3 flex cursor-pointer items-center gap-2 rounded-panel border border-line px-2.5 py-1.5 text-[12px] text-text-muted hover:border-border hover:text-text-secondary"
          >
            <Command size={12} /> Search… <kbd className="num ml-auto rounded-chip border border-line px-1 text-[10px]">⌘K</kbd>
          </button>

          <nav className="flex-1 px-3 py-3">
            {NAV_GROUPS.map((g) => (
              <div key={g.heading} className="mb-4">
                <p className="micro-label px-2 pb-1 text-[9.5px] text-text-muted">{g.heading}</p>
                {g.items.map((item) => (
                  <NavLink
                    key={item.to} to={item.to} end={item.end} onClick={() => setNavOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-panel px-2.5 py-1.5 text-[13px] font-medium ${
                        isActive ? 'bg-accent/10 text-accent-hover' : 'text-text-secondary hover:bg-neutral-100 hover:text-text-main'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 border-t border-line px-4 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[12px] font-bold text-accent-hover">
              {(user.email || '?')[0].toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold">{user.email}</p>
              <p className="num text-[10px] capitalize text-text-muted">{profile?.role || '…'} · Solapur</p>
            </div>
            <button onClick={handleLogout} title="Sign out" className="cursor-pointer text-text-muted hover:text-negative">
              <LogOut size={13} />
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-3 py-4 md:ml-52 md:px-6 md:py-5">
          <div className="mb-3 flex items-center gap-2 md:hidden">
            <button onClick={() => setNavOpen(true)} className="flex cursor-pointer items-center gap-1.5 rounded-panel border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-semibold" aria-label="Open menu">
              <Menu size={15} /> Menu
            </button>
          </div>
          <Outlet context={{ user, profile }} />
        </main>
      </div>
    </div>
  );
}
