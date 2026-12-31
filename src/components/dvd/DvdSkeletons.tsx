const SKELETON_CARD_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

export function DvdCollectionPageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Chargement de la DVDthèque"
      className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] md:flex"
    >
      {/* Sidebar desktop skeleton */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)] md:bg-[var(--bg-card)] md:p-4 lg:w-72">
        <div className="mb-5 flex items-center gap-2.5 px-1">
          <div className="h-10 w-10 shrink-0 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="h-3.5 w-28 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-2.5 w-16 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
          </div>
        </div>

        <div className="mb-5 h-10 w-full animate-pulse rounded-2xl bg-amber-400/35 dark:bg-amber-500/20" />

        <div className="mb-6 space-y-2">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-10 w-full animate-pulse rounded-2xl bg-zinc-200/75 dark:bg-zinc-800/75"
            />
          ))}
        </div>

        <div className="mt-auto h-11 w-full animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70" />
      </aside>

      <div className="min-w-0 flex-1">
        {/* Header mobile skeleton */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 px-3.5 py-2.5 backdrop-blur-md safe-pt dark:bg-[#09090b]/85 md:hidden">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-4 w-24 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
            </div>
            <div className="h-8 w-24 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl space-y-4 px-3.5 pb-28 pt-4 md:px-6 md:pb-10 md:pt-6 lg:px-8">
          {/* Silhouette barre de filtres */}
          <div className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-sm dark:shadow-none">
            <div className="h-11 w-full animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/80" />
            <div className="flex items-center gap-2">
              <div className="h-9 flex-1 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70" />
              <div className="h-9 w-24 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70" />
            </div>
            <div className="flex items-center gap-1.5 overflow-hidden">
              <div className="h-7 w-14 shrink-0 animate-pulse rounded-full bg-amber-400/35 dark:bg-amber-500/20" />
              <div className="h-7 w-16 shrink-0 animate-pulse rounded-full bg-zinc-200/70 dark:bg-zinc-800/70" />
              <div className="h-7 w-16 shrink-0 animate-pulse rounded-full bg-zinc-200/70 dark:bg-zinc-800/70" />
              <div className="h-7 w-20 shrink-0 animate-pulse rounded-full bg-zinc-200/70 dark:bg-zinc-800/70" />
              <div className="h-7 w-28 shrink-0 animate-pulse rounded-full bg-zinc-200/70 dark:bg-zinc-800/70" />
            </div>
          </div>

          {/* Silhouette compteur / mode d'affichage / tri */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="h-3.5 w-20 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
            <div className="flex items-center gap-2">
              <div className="h-8 w-16 animate-pulse rounded-xl bg-zinc-200/75 dark:bg-zinc-800/75" />
              <div className="h-8 w-32 animate-pulse rounded-xl bg-zinc-200/75 dark:bg-zinc-800/75" />
            </div>
          </div>

          {/* Grille de cartes d'affiches aspect-[2/3] */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {SKELETON_CARD_IDS.map((idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]"
              >
                <div className="aspect-[2/3] w-full animate-pulse bg-zinc-200/85 dark:bg-zinc-800/80" />
                <div className="space-y-1.5 p-2">
                  <div className="h-3 w-4/5 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-2.5 w-10 animate-pulse rounded-full bg-zinc-200/75 dark:bg-zinc-800/75" />
                    <div className="h-2.5 w-8 animate-pulse rounded-full bg-zinc-200/75 dark:bg-zinc-800/75" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}

export function DvdDetailPageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Chargement de la fiche"
      className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]"
    >
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 backdrop-blur-md safe-pt dark:bg-[#09090b]/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-4 w-40 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="h-9 w-9 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800 md:w-24" />
            <div className="h-9 w-9 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800 md:w-24" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 pb-10 pt-5 md:px-6 md:pt-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[280px_1fr] md:items-start md:gap-8">
          <div className="flex flex-col items-center space-y-3 md:items-stretch">
            <div className="aspect-[2/3] w-48 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-zinc-200/85 dark:bg-zinc-800/80 sm:w-56 md:w-full" />
            <div className="h-10 w-full max-w-xs animate-pulse rounded-2xl bg-amber-400/35 dark:bg-amber-500/20 md:max-w-none" />
            <div className="h-10 w-full max-w-xs animate-pulse rounded-2xl bg-zinc-200/75 dark:bg-zinc-800/75 md:max-w-none" />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-2.5">
              <div className="h-5 w-16 animate-pulse rounded-lg bg-amber-400/35 dark:bg-amber-500/20" />
              <div className="h-7 w-3/4 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="flex flex-wrap gap-2">
                <div className="h-6 w-14 animate-pulse rounded-lg bg-zinc-200/80 dark:bg-zinc-800/80" />
                <div className="h-6 w-16 animate-pulse rounded-lg bg-zinc-200/80 dark:bg-zinc-800/80" />
                <div className="h-6 w-20 animate-pulse rounded-lg bg-zinc-200/80 dark:bg-zinc-800/80" />
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
              <div className="h-3 w-20 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3 w-full animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
              <div className="h-3 w-5/6 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
              <div className="h-3 w-2/3 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
            </div>

            <div className="h-24 w-full animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]" />
            <div className="h-12 w-full animate-pulse rounded-2xl bg-amber-400/30 dark:bg-amber-500/15" />
          </div>
        </div>
      </main>
    </div>
  );
}
