import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants';
import { securityHeaders } from './lib/security-headers';

// Id buildu (docs/code/server-events.md – Nasazení): každý produkční build má vlastní. Next ho
// použije jako `deploymentId` (ochrana proti míchání verzí, `?dpl=` u souborů) a my ho posíláme
// v `sync` událostí ze serveru – otevřený panel se starým kódem se po nasazení sám načte znovu.

/** Nové id buildu: krátký hash commitu (je-li git) a čas buildu. */
function newDeploymentId(): string {
  let commit = 'build';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    // build mimo git (archiv na serveru) – stačí čas
  }
  return `${commit}-${Date.now().toString(36)}`;
}

/** `next start` načte konfiguraci znovu – id hotového buildu je v jeho výstupu. */
function builtDeploymentId(): string | undefined {
  try {
    const file = path.join(process.cwd(), '.next', 'required-server-files.json');
    const built = JSON.parse(readFileSync(file, 'utf8')) as { config?: { deploymentId?: unknown } };
    const id = built.config?.deploymentId;
    return typeof id === 'string' && id !== '' ? id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Id buildu pro fázi: `NEXT_DEPLOYMENT_ID` z prostředí nasazení má přednost (čte ho i Next),
 * jinak ho build vytvoří (a předá podprocesům buildu, které konfiguraci načítají znovu), start
 * ho přečte z hotového buildu a vývoj žádné nemá.
 */
function deploymentIdFor(phase: string): string | undefined {
  const fromEnv = process.env.NEXT_DEPLOYMENT_ID;
  if (fromEnv) return fromEnv;
  if (phase === PHASE_PRODUCTION_BUILD) {
    const id = newDeploymentId();
    process.env.NEXT_DEPLOYMENT_ID = id;
    return id;
  }
  if (phase === PHASE_PRODUCTION_SERVER) return builtDeploymentId();
  return undefined;
}

/**
 * Stálý klíč server actions (`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, apps/web/.env.example) čte Next
 * sám při buildu; tady jen ověříme tvar, ať chybný klíč neshodí až první akci hráče.
 */
function checkActionsKey(): void {
  const key = process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY;
  if (!key) return;
  const bytes = Buffer.from(key, 'base64');
  if (![16, 24, 32].includes(bytes.length) || bytes.toString('base64') !== key) {
    throw new Error(
      'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY musí být base64 klíče AES o 16, 24 nebo 32 bajtech ' +
        '(např. `openssl rand -base64 32`).',
    );
  }
}

export default function nextConfig(phase: string): NextConfig {
  checkActionsKey();
  const deploymentId = deploymentIdFor(phase);
  return {
    // Standalone build – na VPS běží přes PM2 bez celého node_modules.
    output: 'standalone',
    transpilePackages: ['@bohemia/game'],
    // Ikonka dev režimu by vlevo dole překrývala info o políčku.
    devIndicators: { position: 'bottom-right' },
    ...(deploymentId !== undefined ? { deploymentId } : {}),
    // Id buildu vložené při buildu do kódu serveru i prohlížeče (`lib/server-events/protocol.ts`);
    // ve vývoji „dev“ – stránka se po změně kódu sama nenačítá.
    env: { BOHEMIA_BUILD_ID: deploymentId ?? 'dev' },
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
}
