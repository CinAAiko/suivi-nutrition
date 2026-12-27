import { createManifestResponse, createSubAppManifest } from '@/lib/pwa';

export const dynamic = 'force-static';

export function GET(): Response {
  const manifest = createSubAppManifest({
    id: '/backup',
    name: 'Sauvegardes Portail',
    shortName: 'Sauvegardes',
    description:
      'Export JSON et restauration complète ou fusionnée des données du Portail Famille.',
    startUrl: '/backup',
    scope: '/backup',
    backgroundColor: '#09090b',
    themeColor: '#09090b',
    orientation: 'any',
  });

  return createManifestResponse(manifest);
}
