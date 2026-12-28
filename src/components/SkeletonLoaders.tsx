import React from "react";

export function ProductGridSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="Loading artifact exhibition"
      className="w-full py-12 sm:py-16 px-4 sm:px-8 lg:px-12 xl:px-16 bg-brand-bg border-b-2 border-brand-text"
    >
      <div className="w-full space-y-8">
        {/* Toolbar Skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-text/20 pb-5">
          <div className="flex items-center gap-3">
            <div className="h-8 w-28 border border-brand-text/30 sym-skeleton-block" />
            <div className="h-8 w-28 border border-brand-text/30 sym-skeleton-block" />
          </div>
          <div className="h-8 w-36 border border-brand-text/30 sym-skeleton-block" />
        </div>

        {/* 3-Column Editorial Artifact Card Skeletons */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="border-2 border-brand-text bg-brand-surface p-4 flex flex-col gap-4 neo-shadow-sm"
            >
              <div className="aspect-[4/3] w-full border border-brand-text/25 sym-skeleton-block" />
              <div className="space-y-2.5 pt-1">
                <div className="h-3 w-24 sym-skeleton-block" />
                <div className="h-6 w-3/4 sym-skeleton-block" />
                <div className="h-4 w-full sym-skeleton-block" />
              </div>
              <div className="pt-3 border-t border-brand-text/15 flex items-center justify-between">
                <div className="h-5 w-20 sym-skeleton-block" />
                <div className="h-9 w-28 border border-brand-text/30 sym-skeleton-block" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ArtifactDetailSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading artifact specification"
      className="min-h-screen w-full bg-brand-bg text-brand-text pt-16 pb-20 px-4 sm:px-6 lg:px-10 xl:px-12"
    >
      <div className="w-full space-y-6">
        {/* Top bar */}
        <div className="h-12 w-full border-b border-brand-text/20 flex items-center justify-between">
          <div className="h-7 w-24 sym-skeleton-block border border-brand-text/20" />
          <div className="h-7 w-44 sym-skeleton-block border border-brand-text/20" />
        </div>

        {/* Two-column showroom split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-7 space-y-4">
            <div className="aspect-square sm:aspect-[4/3] w-full border-2 border-brand-text sym-skeleton-block neo-shadow" />
            <div className="flex gap-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="w-16 h-16 border-2 border-brand-text/40 sym-skeleton-block"
                />
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="h-4 w-32 sym-skeleton-block" />
            <div className="h-10 w-4/5 sym-skeleton-block" />
            <div className="h-20 w-full sym-skeleton-block border border-brand-text/20" />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="h-14 border-2 border-brand-text/40 sym-skeleton-block" />
              <div className="h-14 border-2 border-brand-text/40 sym-skeleton-block" />
            </div>
            <div className="h-12 w-full border-2 border-brand-text sym-skeleton-block" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading page"
      className="min-h-screen w-full bg-brand-bg text-brand-text pt-16 pb-20 px-4 sm:px-6 lg:px-10 xl:px-12"
    >
      <div className="w-full space-y-8">
        <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 neo-shadow space-y-3">
          <div className="h-10 w-2/3 max-w-xl sym-skeleton-block" />
          <div className="h-5 w-full max-w-2xl sym-skeleton-block" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="h-48 border border-brand-text/25 sym-skeleton-block" />
          <div className="h-48 border border-brand-text/25 sym-skeleton-block" />
        </div>
        <div className="h-40 border border-brand-text/25 sym-skeleton-block" />
      </div>
    </div>
  );
}
