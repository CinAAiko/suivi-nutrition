import type { Metadata } from 'next';
import { ChevronRight, DatabaseBackup, Disc3, LayoutGrid, Utensils } from 'lucide-react';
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
      <header className="mb-6 mt-4 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#27272a] bg-[#121216] text-zinc-100">
          <LayoutGrid className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Portail Famille
          </h1>
          <p className="text-xs text-zinc-400">
            Lanceur d&apos;applications PWA personnelles &amp; familiales
          </p>
        </div>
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
                className="group flex items-center gap-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4 transition active:scale-[0.99] hover:border-zinc-700"
              >
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border"
                  style={iconBoxStyle}
                >
                  <AppIcon icon={app.icon} className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-white">{app.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {app.description}
                  </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-900/80 text-zinc-400 transition group-hover:border-zinc-600 group-hover:text-white">
                  <ChevronRight className="h-4 w-4" />
                </span>
              </a>
            );
          }

          return (
            <div
              key={app.id}
              aria-disabled="true"
              className="flex cursor-not-allowed items-center gap-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4 opacity-60"
            >
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border"
                style={iconBoxStyle}
              >
                <AppIcon icon={app.icon} className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-base font-semibold text-zinc-200">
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
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  {app.description}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      <footer className="mt-auto pt-8">
        <div className="rounded-2xl border border-[#27272a] bg-[#121216]/70 px-4 py-3 text-center text-[11px] leading-relaxed text-zinc-500">
          Chaque application est autonome et s&apos;installe séparément via{' '}
          <span className="text-zinc-300">Sur l&apos;écran d&apos;accueil</span>{' '}
          après ouverture.
        </div>
      </footer>
    </main>
  );
}
