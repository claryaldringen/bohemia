import { describe, expect, it } from 'vitest';
import { securityHeaders } from '../security-headers';

describe('securityHeaders', () => {
  const keys = (env: string | undefined): string[] => securityHeaders(env).map((h) => h.key);

  it('HSTS jen v produkci – lokální vývoj přes http ho nedostane', () => {
    expect(keys('production')).toContain('Strict-Transport-Security');
    expect(keys('development')).not.toContain('Strict-Transport-Security');
    expect(keys(undefined)).not.toContain('Strict-Transport-Security');
  });

  it('ochrana proti vložení do rámu a čichání typu vždy', () => {
    for (const env of ['production', 'development']) {
      expect(keys(env)).toEqual(
        expect.arrayContaining(['X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy']),
      );
    }
  });
});
