export type PortalAppIcon = 'nutrition' | 'dvd' | 'backup';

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
      'Collection de films et séries, étagères, prêts, visionnages par membre et tirage au sort.',
    href: '/dvd',
    accentColor: '#f59e0b',
    icon: 'dvd',
    active: true,
  },
  {
    id: 'backup',
    name: 'Sauvegardes',
    shortName: 'Sauvegardes',
    description:
      'Export JSON et restauration complète ou fusionnée de Nutrition et DVDthèque.',
    href: '/backup',
    accentColor: '#38bdf8',
    icon: 'backup',
    active: true,
  },
] as const;
