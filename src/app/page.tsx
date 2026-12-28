import type { Metadata } from 'next';
import { ChevronRight, DatabaseBackup, Disc3, LayoutGrid, Utensils } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PORTAL_APPS, type PortalAppIcon } from '@/lib/apps';

export const metadata: Metadata = {
  title: 'Portail Famille',
  appleWebApp: {
    capable: true,
    title: 'Famille',
    statusBarStyle: 'black-translucent',
  },
};

function AppIcon({ icon, className }: { icon: PortalAppIcon; className?: string }) {
  switch (icon) {
    case 'nutrition':
      return <Utensils className={className} />;
    case 'dvd':
      return <Disc3 className={className} />;
    case 'backup':
      return <DatabaseBackup className={className} />;
  }
}

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 safe-pt safe-pb">
      <header className="mb-6 mt-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm dark:shadow-none">
            <LayoutGrid className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Portail Famille
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Lanceur d&apos;applications PWA personnelles &amp; familiales
            </p>
          </div>
        </div>
        <ThemeToggle compact className="shrink-0" />
      </header>

      <section aria-label="Applications disponibles" className="space-y-3">
        {PORTAL_APPS.map((app) => {
          const iconBoxStyle = {
            backgroundColor: `${app.accentColor}1f`,
            borderColor: `${app.accentColor}40`,
            color: app.accentColor,
          };

          if (app.active) {
            return (
              /* Utilisation volontaire de <a> (et non next/link) pour forcer le rechargement complet
                 de <link rel="manifest"> et <meta name="apple-mobile-web-app-title"> sur Safari iOS
                 avant un ajout « Sur l'écran d'accueil ». */
              <a
                key={app.id}
                href={app.href}
                className="group flex items-center gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm transition active:scale-[0.99] hover:border-[var(--border-strong)] dark:shadow-none"
              >
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border"
                  style={iconBoxStyle}
                >
                  <AppIcon icon={app.icon} className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">{app.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {app.description}
                  </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition group-hover:border-[var(--border-strong)] group-hover:text-[var(--text-primary)]">
                  <ChevronRight className="h-4 w-4" />
                </span>
              </a>
            );
          }

          return (
            <div
              key={app.id}
              aria-disabled="true"
              className="flex cursor-not-allowed items-center gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 opacity-60 shadow-sm dark:shadow-none"
            >
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border"
                style={iconBoxStyle}
              >
                <AppIcon icon={app.icon} className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                    {app.name}
                  </h2>
                  <span
                    className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                    style={{
                      backgroundColor: `${app.accentColor}1a`,
                      borderColor: `${app.accentColor}4d`,
                      color: app.accentColor,
                    }}
                  >
                    {app.badge ?? 'Bientôt'}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  {app.description}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      <footer className="mt-auto pt-8">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/70 px-4 py-3 text-center text-[11px] leading-relaxed text-[var(--text-muted)] shadow-sm dark:shadow-none">
          Chaque application est autonome et s&apos;installe séparément via{' '}
          <span className="font-medium text-zinc-700 dark:text-zinc-300">Sur l&apos;écran d&apos;accueil</span>{' '}
          après ouverture.
        </div>
      </footer>
    </main>
  );
}
