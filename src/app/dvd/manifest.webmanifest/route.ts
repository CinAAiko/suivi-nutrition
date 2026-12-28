import {
  DVD_PWA_ICONS,
  createManifestResponse,
  createSubAppManifest,
} from '@/lib/pwa';

export const dynamic = 'force-static';

export function GET(): Response {
  const manifest = createSubAppManifest({
    id: '/dvd',
    name: 'DVDthèque Famille',
    shortName: 'DVDthèque',
    description:
      'Collection familiale de DVD, Blu-ray et séries, étagères, prêts et tirage au sort.',
    startUrl: '/dvd',
    scope: '/dvd',
    backgroundColor: '#09090b',
    themeColor: '#09090b',
    orientation: 'any',
    icons: [...DVD_PWA_ICONS],
  });

  return createManifestResponse(manifest);
}
