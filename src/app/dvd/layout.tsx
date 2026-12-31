import type { Metadata } from 'next';
import { DvdServiceWorkerRegister } from '@/components/dvd/DvdServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'DVDthèque Famille',
  description:
    'Application mobile-first de gestion de DVDthèque familiale, étagères, prêts, visionnages et tirage au sort.',
  manifest: '/dvd/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'DVDthèque',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [{ url: '/dvd-icon.svg', type: 'image/svg+xml', sizes: 'any' }],
    shortcut: '/dvd-icon.svg',
    apple: '/dvd-icon.svg',
  },
};

export default function DvdLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <DvdServiceWorkerRegister />
      {children}
    </>
  );
}
