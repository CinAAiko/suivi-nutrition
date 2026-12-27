import type { Metadata } from 'next';
import { BackupClient } from '@/components/backup/BackupClient';

// Next.js 15 injecte le manifest.ts racine sur chaque segment layout ;
// réaffirmer manifest sur la page feuille garantit <link rel="manifest" href="/backup/manifest.webmanifest">
// tout en conservant title, description et appleWebApp définis dans backup/layout.tsx.
export const metadata: Metadata = {
  manifest: '/backup/manifest.webmanifest',
};

export default function BackupPage() {
  return <BackupClient />;
}
