import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security-headers';

const nextConfig: NextConfig = {
  // Standalone build – na VPS běží přes PM2 bez celého node_modules.
  output: 'standalone',
  transpilePackages: ['@bohemia/game'],
  // Ikonka dev režimu by vlevo dole překrývala info o políčku.
  devIndicators: { position: 'bottom-right' },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders(process.env.NODE_ENV),
      },
      {
        // Sdílené obrázky modelů mají v názvu otisk obsahu (tools/glb-shared-images.mjs) – nová
        // verze = nový soubor, proto smí prohlížeč starý držet napořád. Ostatní soubory v public/
        // (modely, textury, zvuky) mají jméno beze změny – nechávají si výchozí max-age=0 (Next).
        source: '/models/shared/:file([a-z0-9-]+-[0-9a-f]{12}\\.(?:jpg|png|webp))',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
