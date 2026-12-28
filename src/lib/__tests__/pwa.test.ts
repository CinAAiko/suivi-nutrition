import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  DEFAULT_PWA_ICONS,
  DVD_PWA_ICONS,
  createManifestResponse,
  createSubAppManifest,
} from '../pwa';
import { PORTAL_APPS } from '../apps';
import { GET as getDvdManifest } from '../../app/dvd/manifest.webmanifest/route';
import { GET as getBackupManifest } from '../../app/backup/manifest.webmanifest/route';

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
  it('registers Nutrition, DVDthèque and Sauvegardes as active standalone sub-apps', () => {
    const nutrition = PORTAL_APPS.find((app) => app.id === 'nutrition');
    const dvd = PORTAL_APPS.find((app) => app.id === 'dvd');
    const backup = PORTAL_APPS.find((app) => app.id === 'backup');

    assert.ok(nutrition);
    assert.equal(nutrition.href, '/nutrition');
    assert.equal(nutrition.accentColor, '#10b981');
    assert.equal(nutrition.active, true);

    assert.ok(dvd);
    assert.equal(dvd.href, '/dvd');
    assert.equal(dvd.accentColor, '#f59e0b');
    assert.equal(dvd.active, true);
    assert.equal(dvd.badge, undefined);

    assert.ok(backup);
    assert.equal(backup.href, '/backup');
    assert.equal(backup.accentColor, '#38bdf8');
    assert.equal(backup.icon, 'backup');
    assert.equal(backup.active, true);
  });
});

describe('DVD manifest route', () => {
  it('serves a standalone manifest scoped to /dvd with dedicated panda SVG icons', async () => {
    const response = getDvdManifest();
    assert.equal(
      response.headers.get('Content-Type'),
      'application/manifest+json; charset=utf-8',
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.id, '/dvd');
    assert.equal(body.start_url, '/dvd');
    assert.equal(body.scope, '/dvd');
    assert.equal(body.short_name, 'DVDthèque');
    assert.equal(body.display, 'standalone');
    assert.equal(body.theme_color, '#09090b');
    assert.deepEqual(body.icons, DVD_PWA_ICONS);

    const iconSvg = readFileSync(
      resolve(process.cwd(), 'public/dvd-icon.svg'),
      'utf8',
    );
    const maskableSvg = readFileSync(
      resolve(process.cwd(), 'public/dvd-icon-maskable.svg'),
      'utf8',
    );
    assert.ok(iconSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(maskableSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
  });
});

describe('Backup manifest route', () => {
  it('serves a standalone manifest scoped to /backup', async () => {
    const response = getBackupManifest();
    assert.equal(
      response.headers.get('Content-Type'),
      'application/manifest+json; charset=utf-8',
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.id, '/backup');
    assert.equal(body.start_url, '/backup');
    assert.equal(body.scope, '/backup');
    assert.equal(body.short_name, 'Sauvegardes');
    assert.equal(body.display, 'standalone');
    assert.equal(body.theme_color, '#09090b');
  });
});
