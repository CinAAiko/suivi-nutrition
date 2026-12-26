import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';

// Next.js 15 injecte le manifest.ts racine sur chaque segment layout ;
// réaffirmer manifest sur la page feuille garantit <link rel="manifest" href="/nutrition/manifest.webmanifest">
// tout en conservant title, description et appleWebApp définis dans nutrition/layout.tsx.
export const metadata: Metadata = {
  manifest: '/nutrition/manifest.webmanifest',
};

export default function NutritionPage() {
  return <AppShell />;
}
