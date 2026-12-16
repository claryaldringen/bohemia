/** Hlavička odpovědi (tvar `headers()` v next.config.ts). */
export interface SecurityHeader {
  key: string;
  value: string;
}

/**
 * Bezpečnostní hlavičky všech stránek. HSTS (prohlížeč se k webu vrací jen přes HTTPS, první
 * požadavek přes HTTP nejde podvrhnout) jen v produkci – `next build` / `next start`; lokální vývoj
 * běží přes http a e2e na localhostu (tam ho prohlížeč přes http ignoruje).
 */
export function securityHeaders(nodeEnv: string | undefined): SecurityHeader[] {
  return [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Jen frame-ancestors – přísné script-src/style-src by rozbilo inline skripty Next.js.
    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ...(nodeEnv === 'production'
      ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
      : []),
  ];
}
