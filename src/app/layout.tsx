import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { PinGate } from '@/components/PinGate';
import { ThemeProvider } from '@/components/ThemeProvider';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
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
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${inter.className} min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]`}
      >
        <ThemeProvider>
          <PinGate>{children}</PinGate>
        </ThemeProvider>
      </body>
    </html>
  );
}
