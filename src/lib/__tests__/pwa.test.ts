import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PWA_ICONS,
  createManifestResponse,
  createSubAppManifest,
} from '../pwa';
import { PORTAL_APPS } from '../apps';

describe('createSubAppManifest', () => {
  it('maps options to a standardized standalone manifest with defaults', () => {
    const manifest = createSubAppManifest({
      id: '/nutrition',
      name: 'Suivi Nutrition & Quête',
      shortName: 'Nutrition',
      startUrl: '/nutrition',
      scope: '/nutrition',
    });

    assert.equal(manifest.id, '/nutrition');
    assert.equal(manifest.name, 'Suivi Nutrition & Quête');
    assert.equal(manifest.short_name, 'Nutrition');
    assert.equal(manifest.start_url, '/nutrition');
    assert.equal(manifest.scope, '/nutrition');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.background_color, '#09090b');
    assert.equal(manifest.theme_color, '#09090b');
    assert.equal(manifest.orientation, 'portrait');
    assert.equal('description' in manifest, false);
    assert.deepEqual(manifest.icons, DEFAULT_PWA_ICONS);
  });

  it('respects custom colors, description, orientation, and clones icons', () => {
    const customIcons = [
      {
        src: '/dvd-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any' as const,
      },
    ];

    const manifest = createSubAppManifest({
      id: '/dvd',
      name: 'DVDthèque Famille',
      shortName: 'DVDthèque',
      description: 'Gestion de DVD en famille.',
      startUrl: '/dvd',
      scope: '/dvd',
      backgroundColor: '#121216',
      themeColor: '#f59e0b',
      orientation: 'any',
      icons: customIcons,
    });

    customIcons[0].src = '/mutated.svg';

    assert.equal(manifest.description, 'Gestion de DVD en famille.');
    assert.equal(manifest.background_color, '#121216');
    assert.equal(manifest.theme_color, '#f59e0b');
    assert.equal(manifest.orientation, 'any');
    assert.equal(manifest.icons[0].src, '/dvd-icon.svg');
    assert.notEqual(manifest.icons, DEFAULT_PWA_ICONS);
  });

  it('builds a JSON manifest response with proper headers', async () => {
    const manifest = createSubAppManifest({
      id: '/nutrition',
      name: 'Suivi Nutrition & Quête',
      shortName: 'Nutrition',
      startUrl: '/nutrition',
      scope: '/nutrition',
    });

    const response = createManifestResponse(manifest);

    assert.equal(
      response.headers.get('Content-Type'),
      'application/manifest+json; charset=utf-8',
    );
    assert.equal(
      response.headers.get('Cache-Control'),
      'public, max-age=0, must-revalidate',
    );
    assert.deepEqual(await response.json(), manifest);
  });
});

describe('PORTAL_APPS', () => {
  it('registers Nutrition as active and DVDthèque as upcoming', () => {
    const nutrition = PORTAL_APPS.find((app) => app.id === 'nutrition');
    const dvd = PORTAL_APPS.find((app) => app.id === 'dvd');

    assert.ok(nutrition);
    assert.equal(nutrition.href, '/nutrition');
    assert.equal(nutrition.accentColor, '#10b981');
    assert.equal(nutrition.active, true);

    assert.ok(dvd);
    assert.equal(dvd.href, '/dvd');
    assert.equal(dvd.accentColor, '#f59e0b');
    assert.equal(dvd.active, false);
    assert.equal(dvd.badge, 'Bientôt');
  });
});
