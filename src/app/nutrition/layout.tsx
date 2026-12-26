import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Suivi Nutrition & Quête',
  description:
    'Application mobile-first de suivi des macronutriments, recettes partagées et quête déficit calorique.',
  manifest: '/nutrition/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Nutrition',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function NutritionLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
