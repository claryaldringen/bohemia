import { describe, expect, it } from 'vitest';
import { smtpConfig } from '../mail';

describe('nastavení SMTP z prostředí', () => {
  it('bez proměnných se neposílá', () => {
    expect(smtpConfig({})).toBeNull();
    expect(smtpConfig({ SMTP_URL: ' ', MAIL_FROM: '' })).toBeNull();
  });

  it('obě proměnné dají nastavení', () => {
    expect(
      smtpConfig({
        SMTP_URL: 'smtp://hra:tajne@smtp.example.com:587',
        MAIL_FROM: 'Bohemia <hra@example.com>',
      }),
    ).toEqual({
      url: 'smtp://hra:tajne@smtp.example.com:587',
      from: 'Bohemia <hra@example.com>',
    });
  });

  it('jen jedna z proměnných je chyba nastavení', () => {
    expect(() => smtpConfig({ SMTP_URL: 'smtp://smtp.example.com' })).toThrow(/MAIL_FROM/);
    expect(() => smtpConfig({ MAIL_FROM: 'hra@example.com' })).toThrow(/SMTP_URL/);
  });

  it('jiné schéma než smtp a smtps je chyba', () => {
    expect(() =>
      smtpConfig({ SMTP_URL: 'https://smtp.example.com', MAIL_FROM: 'hra@example.com' }),
    ).toThrow(/smtp:\/\//);
  });
});
