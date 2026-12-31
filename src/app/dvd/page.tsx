import { Suspense } from 'react';
import type { Metadata } from 'next';
import { DvdShell } from '@/components/dvd/DvdShell';
import { DvdCollectionPageSkeleton } from '@/components/dvd/DvdSkeletons';

// Next.js 15 injecte le manifest.ts racine sur chaque segment layout ;
// réaffirmer manifest sur la page feuille garantit <link rel="manifest" href="/dvd/manifest.webmanifest">
// tout en conservant title, description et appleWebApp définis dans dvd/layout.tsx.
export const metadata: Metadata = {
  manifest: '/dvd/manifest.webmanifest',
};

export default function DvdPage() {
  return (
    <Suspense fallback={<DvdCollectionPageSkeleton />}>
      <DvdShell />
    </Suspense>
  );
}
