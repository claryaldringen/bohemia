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
    ];
  },
};

export default nextConfig;
