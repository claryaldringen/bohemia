# Nasazení

Hra běží na doméně **game.tyrovsti.cz**. Martin 23. 12. 2026: „Vidím to tak, že rok 2027 to poběží
jen pro mé kamarády, proto také doména 3. řádu. Bude to takový betatestovací provoz, abychom mohli
hru vyladit“.

Registrace je otevřená, bez omezení na pozvánku (Martin 23. 12. 2026: „Registrace nebudeme nijak
omezovat“).

Do tohoto dokumentu ani nikam jinam do repa nepatří IP adresy, hesla ani přístupy k serveru – repo
je veřejné. Tajemství žijí jen v `apps/web/.env.local` na serveru.

## Co na serveru běží

| Co                        | Jak                                                                    |
| ------------------------- | ---------------------------------------------------------------------- |
| Caddy                     | HTTPS a předávání na web – [`deploy/Caddyfile`](../deploy/Caddyfile)   |
| web (`bohemia-web`)       | `next start` na `127.0.0.1:3011` pod PM2                               |
| worker (`bohemia-worker`) | `apps/worker` pod PM2 – dopočítává vsi a výpravy, i když nikdo nehraje |
| PostgreSQL 17             | databáze hry na témže serveru, přímé spojení (bez PgBounceru)          |

Procesy PM2 popisuje [`deploy/ecosystem.config.cjs`](../deploy/ecosystem.config.cjs). Web se
spouští přes `next start` z celého repa – stejně jako v e2e testech (`apps/web/playwright.config.ts`);
samostatný `server.js` ze standalone výstupu se nepoužívá a není vyzkoušený. Worker potřebuje celé
`node_modules` tak jako tak (běží přes `tsx`).

Server je sdílený s dalšími aplikacemi – port 3010 je na něm obsazený, hra proto poslouchá na 3011.
Disk je těsný: mezipaměť krajin se omezuje na 512 MB (`LANDSCAPE_CACHE_MAX_MB=512`).

## Co je potřeba mimo server

- **DNS:** záznam `game.tyrovsti.cz` na adresu serveru (A, případně i AAAA).
- **Odesílání e-mailů:** účet u služby, která nabízí SMTP, a u domény odesílatele záznamy SPF a DKIM
  podle návodu té služby. Bez e-mailů nejde dokončit registrace e-mailem ani obnovit heslo.
- **Google přihlášení (volitelné):** v Google Cloud Console přidat k OAuth klientovi redirect URI
  `https://game.tyrovsti.cz/api/auth/callback/google`.

## Prostředí – `apps/web/.env.local` na serveru

Vzor všech proměnných je v [`apps/web/.env.example`](../apps/web/.env.example). Soubor čte web
i worker. Práva souboru jen pro uživatele, pod kterým hra běží (`chmod 600`).

| Proměnná                                   | Hodnota                                                             |
| ------------------------------------------ | ------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                       | nové tajemství: `openssl rand -base64 32`                           |
| `BETTER_AUTH_URL`                          | `https://game.tyrovsti.cz`                                          |
| `DATABASE_URL`                             | databáze hry na serveru                                             |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`       | `openssl rand -base64 32`, jednou a napořád – čte ho `next build`   |
| `WORLD_SEED`                               | celé číslo 0 … 2147483647; po prvním startu se **nikdy nemění**     |
| `SMTP_URL`, `MAIL_FROM`                    | odesílání e-mailů (`apps/web/lib/mail.ts`)                          |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | jen s přihlášením přes Google                                       |
| `WORLD_START`, `WORLD_END`                 | **nenastavovat** – bez nich běží ostrý svět 1. 1. 2027 – 1. 1. 2028 |

Web i worker při startu zapíšou identitu světa (začátek, konec, seed) do databáze a při každém
dalším startu ji porovnají (`checkWorldIdentity`); s jinou identitou ostrý svět nenaběhne.

Zkušební nasazení před 1. 1. 2027 (ověření registrace, e-mailů a workeru) patří do **jiné
databáze** s nastaveným `WORLD_START` a `WORLD_END`; ostrý svět pak začne s čistou databází.

## První nasazení

Na serveru je Node 24 (`.nvmrc`), PM2, Caddy a PostgreSQL 17.

```bash
git clone <adresa repa> bohemia && cd bohemia
npm ci
# apps/web/.env.local podle tabulky výš
createdb bohemia                                   # databáze z DATABASE_URL
DATABASE_URL=<adresa databáze> npm run db:migrate
npm run build -w @bohemia/web                      # čte NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
pm2 start deploy/ecosystem.config.cjs && pm2 save
pm2 startup                                        # start po restartu serveru – vypíše příkaz
```

`deploy/Caddyfile` se zkopíruje do nastavení Caddy (nebo se z něj importuje) a Caddy se načte znovu.

Kontrola po startu:

- `https://game.tyrovsti.cz` ukáže úvodní stránku s platným certifikátem,
- registrace pošle e-mail a odkaz z něj účet ověří,
- `pm2 logs bohemia-worker` ukáže řádek `start –` a kola dopočtu,
- ve hře doběhne akce bez obnovení stránky (události ze serveru přes `/api/events`).

## Nová verze

```bash
git pull
npm ci
DATABASE_URL=<adresa databáze> npm run db:migrate   # před tím záloha, viz níž
npm run build -w @bohemia/web
pm2 reload deploy/ecosystem.config.cjs
```

Otevřené panely hráčů se po nasazení samy načtou znovu v klidné chvíli
(`docs/code/server-events.md` – Nová verze a otevřené panely). Worker při ukončení dokončí
rozpočítanou dávku (`docs/code/worker.md` – Ukončení).

**Krajina v betě:** rok 2027 je betatest, krajinu a kostru světa upravovat lze (Martin 23. 12. 2026:
„Smíš krajinu upravovat“). Změna generátoru ale změní i mapy už založených vsí – takovou verzi
nasadit jen po domluvě s Martinem a s novým založením světa (čistá databáze, případně nový
`WORLD_SEED`). Zlaté otisky v testech dál hlídají, že se krajina nezmění omylem.

## Zálohy

Jediný stav hry je databáze. Denní záloha a záloha před každou migrací:

```bash
pg_dump --format=custom --file=bohemia-$(date +%F).dump <adresa databáze>
```

Zálohy patří mimo server (jiný stroj nebo úložiště) a mazat je po dohodnuté době. Obnova:
`pg_restore --clean --dbname=<adresa databáze> soubor.dump` se zastaveným webem i workerem.

## Na co si dát pozor

- **Adresa hráče:** přihlašování omezuje pokusy podle hlavičky `X-Forwarded-For` s jedinou hodnotou
  (výchozí chování Better Auth bez `trustedProxies`). Tu nastavuje jen Caddy; web proto poslouchá
  jen na `127.0.0.1`. Kdyby byl port 3011 dostupný zvenku, šlo by omezení obejít podvrženou hlavičkou.
- **Události ze serveru:** `/api/events` jde přes Caddy bez komprese a bez zadržování
  (`flush_interval -1`). `LISTEN` potřebuje přímé spojení na PostgreSQL.
- **Vývojové nástroje** (skok v čase) jsou v produkci vypnuté bez ohledu na účet (`devToolsEnabled`).
- **Mezipaměť krajin** na disku (`~/.cache/bohemia/landscapes`, nejvýš 2 GB) sdílí web i worker.
- **Zprávy od hráčů** z knihy (záložka Kontakt): `DATABASE_URL=<adresa databáze> npm run contact-log`.

## Stav

- **23. 12. 2026 – zkušební nasazení:** hra běží na `https://game.tyrovsti.cz` se zkušebním světem
  (vlastní databáze, `WORLD_START` 23. 12. 2026) ve složce `/opt/bohemia`. Ověřeno: migrace na
  PostgreSQL 16 (vývoj běží na 17), sestavení, start webu i workeru pod PM2, certifikát a předávání
  přes Caddy, `/api/events` bez přihlášení vrací 401, port webu není dostupný zvenku.
- **25. 12. 2026 – e-maily odcházejí:** `SMTP_URL` a `MAIL_FROM` jsou nastavené na schránku
  `game@tyrovsti.cz` (Seznam Email Profi, port 587 – odchozí 465 poskytovatel serveru blokuje).
  Ověřeno: přihlášení k SMTP ze serveru a zkušební e-mail do Gmailu (Martin 25. 12. 2026:
  „email se zdá ok“). Registrační e-mail s odkazem zatím nikdo nevyzkoušel.
- **Neověřeno:** registrace a hra skutečného hráče na serveru, proud událostí ze serveru při hře,
  paměť a disk při víc hráčích, zálohy (zatím žádné nejsou nastavené).
- **Ostrý svět** od 1. 1. 2027 potřebuje čistou databázi a prostředí bez `WORLD_START` a `WORLD_END`.
