export interface PwaManifestIcon {
  src: string;
  sizes: string;
  type?: string;
  purpose?: 'any' | 'maskable' | 'monochrome';
}

export type PwaOrientation = 'portrait' | 'landscape' | 'any' | 'natural';

export interface SubAppManifestOptions {
  id: string;
  name: string;
  shortName: string;
  description?: string;
  startUrl: string;
  scope: string;
  backgroundColor?: string;
  themeColor?: string;
  orientation?: PwaOrientation;
  icons?: PwaManifestIcon[];
}

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description?: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  orientation: PwaOrientation;
  icons: PwaManifestIcon[];
}

export const DEFAULT_PWA_ICONS: readonly PwaManifestIcon[] = [
  {
    src: '/icon.svg',
    sizes: 'any',
    type: 'image/svg+xml',
    purpose: 'any',
  },
  {
    src: '/icon-maskable.svg',
    sizes: 'any',
    type: 'image/svg+xml',
    purpose: 'maskable',
  },
];

export const DVD_PWA_ICONS: readonly PwaManifestIcon[] = [
  {
    src: '/dvd-icon.svg',
    sizes: 'any',
    type: 'image/svg+xml',
    purpose: 'any',
  },
  {
    src: '/dvd-icon-maskable.svg',
    sizes: 'any',
    type: 'image/svg+xml',
    purpose: 'maskable',
  },
];

export function createSubAppManifest({
  id,
  name,
  shortName,
  description,
  startUrl,
  scope,
  backgroundColor = '#09090b',
  themeColor = '#09090b',
  orientation = 'portrait',
  icons = [...DEFAULT_PWA_ICONS],
}: SubAppManifestOptions): WebAppManifest {
  const manifest: WebAppManifest = {
    id,
    name,
    short_name: shortName,
    start_url: startUrl,
    scope,
    display: 'standalone',
    background_color: backgroundColor,
    theme_color: themeColor,
    orientation,
    icons: icons.map((icon) => ({ ...icon })),
  };

  if (description !== undefined) {
    manifest.description = description;
  }

  return manifest;
}

export function createManifestResponse(manifest: WebAppManifest): Response {
  return new Response(JSON.stringify(manifest), {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
}
