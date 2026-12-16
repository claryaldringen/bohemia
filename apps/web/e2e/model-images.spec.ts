import { test, expect } from '@playwright/test';
import { registerAndEnterGame, useUniqueClientIp } from './helpers';

test.beforeEach(async ({ context }) => {
  await useUniqueClientIp(context);
});

// Bezhlavý prohlížeč kreslí scénu softwarově – příprava krajiny trvá ≈ 15 s.
test.describe.configure({ timeout: 90_000 });

// Sdílené obrázky modelů (docs/code/scene.md – Sdílené obrázky modelů): atlas nebo textura, kterou
// používá víc GLB, leží jednou v /models/shared/ – scéna ho stáhne (a nahraje na GPU) jednou a jen
// tyto soubory s otiskem ve jménu smí prohlížeč držet napořád.
test('sdílený obrázek modelů se stáhne jednou a dlouhou cache má jen on', async ({ page }) => {
  const shared = new Map<string, number>();
  const cacheControl = new Map<string, string>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (!path.startsWith('/models/')) return;
    cacheControl.set(path, response.headers()['cache-control'] ?? '');
    if (path.startsWith('/models/shared/')) shared.set(path, (shared.get(path) ?? 0) + 1);
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await registerAndEnterGame(page, 'obrazky');
  await expect(page.locator('canvas[data-scene-ready="true"]')).toBeVisible({ timeout: 60_000 });
  // stromy a keře krajiny sdílejí textury (smrky, buky, keře) – aspoň jeden obrázek se stáhne
  await expect.poll(() => shared.size, { timeout: 30_000 }).toBeGreaterThan(0);

  for (const [path, count] of shared) {
    expect(count, path).toBe(1);
    expect(cacheControl.get(path), path).toContain('immutable');
  }
  const models = [...cacheControl].filter(([path]) => path.endsWith('.glb'));
  expect(models.length).toBeGreaterThan(0);
  for (const [path, value] of models) expect(value, path).not.toContain('immutable');
  expect(errors).toEqual([]);
});
