export type PortalAppIcon = 'nutrition' | 'dvd';

export interface PortalApp {
  id: string;
  name: string;
  shortName: string;
  description: string;
  href: string;
  accentColor: string;
  icon: PortalAppIcon;
  active: boolean;
  badge?: string;
}

export const PORTAL_APPS: readonly PortalApp[] = [
  {
    id: 'nutrition',
    name: 'Suivi Nutrition & Quête',
    shortName: 'Nutrition',
    description:
      'Suivi des macronutriments, recettes partagées, quête déficit calorique et tendances.',
    href: '/nutrition',
    accentColor: '#10b981',
    icon: 'nutrition',
    active: true,
  },
  {
    id: 'dvd',
    name: 'DVDthèque Famille',
    shortName: 'DVDthèque',
    description:
      'Catalogue de DVD et films de la famille, prêts et envies de visionnage.',
    href: '/dvd',
    accentColor: '#f59e0b',
    icon: 'dvd',
    active: false,
    badge: 'Bientôt',
  },
] as const;
