import React from 'react';
import { Link } from 'react-router-dom';

// Any address the site does not have (a typo, an old link). Without this route such pages were
// blank (review 2026-12-04). Unknown portal addresses (/app/...) go to the dashboard instead.
export default function NotFound() {
  return (
    <section className="flex min-h-[calc(100vh-80px)] items-center bg-[var(--color-bg-alt)] px-6 pb-24 pt-32">
      <div className="mx-auto w-full max-w-xl text-center">
        <p className="micro-label text-[11px] text-[var(--color-text-muted)]">Page not found</p>
        <h1 className="text-display mt-3 text-3xl font-bold">This page does not exist</h1>
        <p className="mt-4 text-[16px] leading-relaxed text-[var(--color-text-muted)]">
          The link may be old or mistyped.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-block rounded-card bg-accent px-7 py-3.5 text-[15.5px] font-semibold text-white shadow-airtable transition-all duration-150 hover:-translate-y-0.5 hover:bg-accent-hover active:scale-[0.97]"
          >
            Go to the home page
          </Link>
          <Link
            to="/forecast"
            className="inline-block rounded-card border border-border bg-white px-7 py-3.5 text-[15.5px] font-semibold text-text-main transition-all duration-150 hover:-translate-y-0.5 hover:shadow-airtable active:scale-[0.97]"
          >
            View live forecast
          </Link>
        </div>
      </div>
    </section>
  );
}
