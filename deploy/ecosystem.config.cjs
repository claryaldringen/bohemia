// PM2 – web a worker hry (docs/deployment.md). Spouští se z kořene repa:
//   pm2 start deploy/ecosystem.config.cjs && pm2 save
// Tajemství tu nejsou – web i worker čtou apps/web/.env.local na serveru (mimo git).
const path = require('node:path');

const root = path.join(__dirname, '..');

module.exports = {
  apps: [
    {
      name: 'bohemia-web',
      cwd: path.join(root, 'apps/web'),
      script: path.join(root, 'node_modules/next/dist/bin/next'),
      // jen místní rozhraní – ven vede pouze Caddy
      args: 'start --hostname 127.0.0.1 --port 3011',
      env: { NODE_ENV: 'production' },
      // proud událostí ze serveru sám nekončí – po této době PM2 starý proces ukončí
      // (docs/code/server-events.md – Konec starého procesu)
      kill_timeout: 5000,
      max_memory_restart: '1500M',
    },
    {
      name: 'bohemia-worker',
      cwd: path.join(root, 'apps/worker'),
      script: 'src/main.ts',
      interpreter: 'node',
      node_args: '--import tsx',
      env: { NODE_ENV: 'production' },
      // první SIGTERM dokončí rozpočítanou dávku a zavře spojení (docs/code/worker.md – Ukončení)
      kill_timeout: 60000,
    },
  ],
};
