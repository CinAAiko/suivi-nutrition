import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { PinGate } from '@/components/PinGate';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Portail Famille',
  description: 'Portail personnel et familial d’applications PWA.',
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#09090b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="dark">
      <body className={`${inter.className} min-h-screen bg-[#09090b] text-zinc-100`}>
        <PinGate>{children}</PinGate>
      </body>
    </html>
  );
}
