import { createManifestResponse, createSubAppManifest } from '@/lib/pwa';

export const dynamic = 'force-static';

export function GET(): Response {
  const manifest = createSubAppManifest({
    id: '/nutrition',
    name: 'Suivi Nutrition & Quête',
    shortName: 'Nutrition',
    description:
      'Suivi alimentaire macronutriments, recettes partagées et quête déficit calorique famille.',
    startUrl: '/nutrition',
    scope: '/nutrition',
    backgroundColor: '#09090b',
    themeColor: '#09090b',
  });

  return createManifestResponse(manifest);
}
