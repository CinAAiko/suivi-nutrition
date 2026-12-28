import { Suspense } from 'react';
import type { Metadata } from 'next';
import { DvdShell } from '@/components/dvd/DvdShell';

// Next.js 15 injecte le manifest.ts racine sur chaque segment layout ;
// réaffirmer manifest sur la page feuille garantit <link rel="manifest" href="/dvd/manifest.webmanifest">
// tout en conservant title, description et appleWebApp définis dans dvd/layout.tsx.
export const metadata: Metadata = {
  manifest: '/dvd/manifest.webmanifest',
};

export default function DvdPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] text-xs text-[var(--text-secondary)]">
          Initialisation de la DVDthèque...
        </div>
      }
    >
      <DvdShell />
    </Suspense>
  );
}
