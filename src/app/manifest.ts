import type { MetadataRoute } from 'next';
import { createSubAppManifest } from '@/lib/pwa';

export default function manifest(): MetadataRoute.Manifest {
  return createSubAppManifest({
    id: '/',
    name: 'Portail Famille',
    shortName: 'Famille',
    description: 'Portail personnel et familial d’applications PWA.',
    startUrl: '/',
    scope: '/',
    backgroundColor: '#09090b',
    themeColor: '#09090b',
  });
}
