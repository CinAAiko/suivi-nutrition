import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sauvegardes Portail',
  description:
    'Export JSON et restauration complète ou par fusion des données Nutrition & DVDthèque.',
  manifest: '/backup/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Sauvegardes',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function BackupLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
