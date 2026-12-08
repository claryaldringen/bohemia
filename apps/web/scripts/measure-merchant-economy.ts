/**
 * Měření kupecké ekonomiky na kopii dev světa (plán 2026-12-06-merchant-economy – Úloha 6):
 * den po dni `--days` herních dnů od dne světa karavan kopie – krok světa karavan (`stepCaravans`)
 * a dopočet všech vsí (`advanceWorldStep` – táž cesta jako worker, hodiny posunuté o den).
 *
 * Vypíše: (a) přítok a odtok mincí – měšce při vjezdu, díly zastávek, co kupci ve vsích utratili
 * a vrátili vyúčtováním, mýto, zbytek měšce při výjezdu; (b) průměrný díl zastávky a zbytek měšce
 * při výjezdu; (c) ceny masa, vosku a medu v mincích ve vsi s nejvíc příjezdy karavan; (d) vosk
 * spálený na svíčky a chybějící kostelům (dvorec bez vosku svítí loučemi); (e) karavany s prázdnou rukou (otočení na mýtě, vjezd na mapu).
 *
 * Databáze: jen kopie `bohemia_measure*` (`--db`) připravená předem – `createdb`, `pg_dump`
 * dev světa do ní a `npm run db:migrate` s DATABASE_URL kopie. Skript kopii krokuje (svět karavan
 * a vsi) a nic jiného nepíše. Svět (`WORLD_START`, `WORLD_END`) bere z `apps/web/.env.local` – jen
 * tyto dvě proměnné, databázi odtud ne; `--world-start` a `--world-end` mají přednost.
 *
 *   NODE_OPTIONS=--conditions=react-server nice -n 19 npx tsx \
 *     apps/web/scripts/measure-merchant-economy.ts --db bohemia_measure_merchants [--days 365]
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { createDatabase } from '@bohemia/db';
import {
  villageStateOfSqlRow,
  villageStateSelect,
  type VillageStateSqlRow,
} from '@bohemia/db/village-state';
import {
  TOTAL_GAME_DAYS,
  advanceWorldStep,
  caravanPurse,
  coinPriceOf,
  dateOfDayIndex,
  stepCaravans,
  type CaravanDaySave,
  type CaravanRepository,
  type MerchantCaravan,
  type NewVillageEvent,
  type StepCaravansDeps,
  type TradeGood,
  type TradeGoods,
  type VillageState,
  type WorldStepDeps,
} from '@bohemia/game';
import {
  WORKER_LOCK_POOL_SIZE,
  cachedLandscapes,
  createCaravanLandscapes,
  createGameDeps,
  createPlayerLocks,
  currentWorld,
  worldDayOf,
} from '@bohemia/server';
// dnešní svíčky vsi – jádro je ven nevyvádí, měření je potřebuje den po dni
import { candlesTodayKg, waxNeedKg } from '../../../packages/game/src/domain/village/wares/candles';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

/** Databáze měření (`--db`, jen `bohemia_measure*`) – kopie dev světa, nikdy `bohemia` ani `bohemia_play`. */
const MEASURE_DB = arg('db', 'bohemia_measure_merchants');
if (!/^bohemia_measure[a-z0-9_]*$/.test(MEASURE_DB))
  throw new Error('--db musí být bohemia_measure*.');
const MEASURE_URL = `postgres://postgres@127.0.0.1:5432/${MEASURE_DB}`;
const STEP_DAYS = 10;
const STEP_LIMIT = 50;
/** Zboží, jehož ceny se sledují (Úloha 6, Step 2c). */
const PRICE_GOODS: readonly TradeGood[] = ['meat', 'wax', 'honey'];
const EPSILON = 1e-9;

/** Svět z prostředí webu – jen `WORLD_START` a `WORLD_END` (databázi skript bere jen z `--db`). */
function worldEnv(): { start: string; end: string } {
  const file = fileURLToPath(new URL('../.env.local', import.meta.url));
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const value = (name: string): string => {
    const found = new RegExp(`^${name}=(.*)$`, 'm').exec(text);
    return found?.[1]?.trim() ?? '';
  };
  const start = arg('world-start', value('WORLD_START'));
  const end = arg('world-end', value('WORLD_END'));
  if (!start || !end) throw new Error('Chybí WORLD_START a WORLD_END (apps/web/.env.local).');
  return { start, end };
}

/** Řízené hodiny: `Date.now()` vrací okamžik uprostřed dne světa `day`. */
function setWorldDay(day: number, startMs: number, worldMs: number): void {
  const instant = startMs + ((day + 0.5) * worldMs) / TOTAL_GAME_DAYS;
  Date.now = (): number => instant;
  const check = worldDayOf(instant, currentWorld());
  if (!check.ok || check.day !== day) throw new Error(`Hodiny neodpovídají dni ${day}.`);
}

const sumGoods = (goods: TradeGoods | undefined): number =>
  Object.values(goods ?? {}).reduce<number>((sum, v) => sum + (v ?? 0), 0);

function addGoods(into: Map<string, number>, goods: TradeGoods | undefined): void {
  for (const [good, amount] of Object.entries(goods ?? {})) {
    if (amount) into.set(good, (into.get(good) ?? 0) + amount);
  }
}

const fmt = (n: number, digits = 0): string =>
  n.toLocaleString('cs-CZ', { maximumFractionDigits: digits, minimumFractionDigits: digits });

function dateLabel(day: number): string {
  const d = dateOfDayIndex(day);
  return `${d.day}. ${d.month}. ${d.year}`;
}

const goodsLine = (goods: Map<string, number>): string =>
  [...goods]
    .sort((a, b) => b[1] - a[1])
    .map(([good, amount]) => `${good} ${fmt(amount, amount < 10 ? 1 : 0)}`)
    .join(', ') || '–';

/** Co krok světa karavan načetl a uložil a co zapsal do schránek vsí. */
interface StepRecord {
  loaded: MerchantCaravan[];
  saved: CaravanDaySave | null;
  posts: NewVillageEvent[];
}

interface VillageRow {
  id: string;
  name: string;
  lastDay: number;
  state: VillageState;
}

async function readVillages(client: Client): Promise<VillageRow[]> {
  const rows = await client.query<
    VillageStateSqlRow & { id: string; name: string; last_day: number }
  >(
    `select v.id, v.name, v.last_day, ${villageStateSelect('v')}
     from village v join settlement s on s.id = v.settlement_id
     where s.archived_at is null order by v.name`,
  );
  return rows.rows.map((row) => ({
    id: row.id,
    name: row.name,
    lastDay: row.last_day,
    state: villageStateOfSqlRow(row),
  }));
}

interface PricePoint {
  day: number;
  coins: number;
}

/** Svíčky vsi za měření (kg vosku): kostely (vosk chybí jen jim) a dvorec (jinak louče). */
interface CandleTotals {
  needKg: number;
  burnedKg: number;
  missingKg: number;
  /** Dny, kdy kostel neměl svíčky (`churchCandlesLit`) – neslouží. */
  missingDays: number;
  manorNeedKg: number;
  manorBurnedKg: number;
  /** Dny, kdy dvorec svítil (aspoň zčásti) loučemi. */
  torchDays: number;
}

async function main(): Promise<void> {
  const days = Number(arg('days', '365'));
  const world = worldEnv();
  process.env.DATABASE_URL = MEASURE_URL;
  process.env.WORLD_START = world.start;
  process.env.WORLD_END = world.end;
  const startMs = Date.parse(world.start);
  const worldMs = Date.parse(world.end) - startMs;

  const client = new Client({ connectionString: MEASURE_URL });
  await client.connect();
  const db = createDatabase(MEASURE_URL);
  const locks = createPlayerLocks(MEASURE_URL, WORKER_LOCK_POOL_SIZE);
  const gameDeps = createGameDeps(db, {
    landscapes: cachedLandscapes(128),
    pause: () => null,
    locks: locks.locks,
  });
  const stepDeps: WorldStepDeps = { ...gameDeps, now: () => performance.now() };

  // svět karavan jako ve workeru (apps/worker/src/main.ts), jen s záznamem kroku
  const record: StepRecord = { loaded: [], saved: null, posts: [] };
  const base = gameDeps.caravans;
  const caravans: CaravanRepository = {
    world: () => base.world(),
    active: async () => {
      record.loaded = await base.active();
      return record.loaded;
    },
    knownTolls: () => base.knownTolls(),
    knownPlague: () => base.knownPlague(),
    maps: () => base.maps(),
    mapsOn: (cells) => base.mapsOn(cells),
    raids: (fromDay) => base.raids(fromDay),
    saveDay: async (save) => {
      record.saved = save;
      return base.saveDay(save);
    },
  };
  const caravanDeps: StepCaravansDeps = {
    caravans,
    inbox: {
      post: (event) => {
        record.posts.push(event);
        return gameDeps.villages.inbox.post(event);
      },
    },
    patrols: gameDeps.patrols,
    worldSeed: gameDeps.worldSeed,
    cellLandscape: createCaravanLandscapes({
      settlements: gameDeps.settlements,
      landscapes: gameDeps.landscapes,
      worldSeed: gameDeps.worldSeed,
    }),
    streamFords: new Map<string, boolean>(),
    worldReports: gameDeps.worldReports,
    worldDirectory: gameDeps.worldDirectory,
  };

  const startWorld = await base.world();
  if (startWorld === null) throw new Error('Kopie nemá svět karavan (caravan_world).');
  const firstDay = startWorld.day + 1;
  const lastDay = startWorld.day + days;
  // měšec = mince v ruce + díly u kupců (oprava 7. 12. 2026 – díl je jen mez, `wholePurse`)
  const whole = (c: MerchantCaravan): number =>
    (c.purse ?? 0) + (c.handed ?? []).reduce((s, h) => s + h.coins, 0);
  const held = (list: readonly MerchantCaravan[]): number =>
    list.reduce((sum, c) => sum + whole(c), 0);
  const startCaravans = await base.active();
  const heldStart = held(startCaravans);
  let prev = new Map(startCaravans.map((c) => [c.key, structuredClone(c)]));

  const startVillages = await readVillages(client);
  const coinsStart = startVillages.reduce((sum, v) => sum + (v.state.coins ?? 0), 0);
  const names = new Map(startVillages.map((v) => [v.id, v.name]));
  // vyúčtování z doby před měřením se nepočítá
  const ledgerSeen = new Set<string>();
  for (const v of startVillages) {
    for (const e of v.state.caravanLedger ?? []) ledgerSeen.add(`${v.id}|${e.key}|${e.day}`);
  }
  console.log(
    `kopie ${MEASURE_DB}: den světa ${startWorld.day} → ${lastDay} (${days} dní), vsí ${startVillages.length}, karavan ${startCaravans.length}, mince v ruce karavan ${fmt(heldStart)}, mince vsí ${fmt(coinsStart)}`,
  );

  // (a), (b) mince
  let entered = 0;
  const handouts = new Map<string, number>(); // ves|klíč → díly mincí
  const shares: number[] = [];
  const arrivals = new Map<string, number>(); // ves → příjezdy kupců karavan (s dílem)
  const stoppedKeys = new Set<string>();
  let oldMerchants = 0; // zápisy bez dílu (kupec s měšcem bez dna)
  let tolls = 0;
  let turned = 0;
  let turnedEmpty = 0;
  const exitPurses: number[] = [];
  let exitUnsettled = 0;
  let exitUnseen = 0;
  let emptyCaravanDays = 0;
  let emptyMapEntries = 0;
  const everEmpty = new Set<string>();
  // vyúčtování
  const ledgerByPair = new Map<string, number>(); // ves|klíč → mince vrácené
  let ledgerEntries = 0;
  let paidGross = 0;
  const bought = new Map<string, number>();
  const loaded = new Map<string, number>();
  const boughtByVillage = new Map<string, Map<string, number>>();
  // (c) ceny, (d) svíčky
  const prices = new Map<string, Map<TradeGood, PricePoint[]>>(); // ves → zboží → body
  const levels = new Map<string, PricePoint[]>();
  const candles = new Map<string, CandleTotals>();
  const waxPrev = new Map(startVillages.map((v) => [v.id, v.state.wares?.waxKg ?? 0]));
  const started = performance.now();

  for (let day = firstDay; day <= lastDay; day++) {
    setWorldDay(day, startMs, worldMs);
    record.loaded = [];
    record.saved = null;
    record.posts = [];
    const result = await stepCaravans(caravanDeps, day);
    if (result.raced) throw new Error(`Krok karavan dne ${day} uložil někdo jiný.`);
    entered += result.departed;
    const saved = record.saved as CaravanDaySave | null;
    const after = new Map((saved?.caravans ?? []).map((c) => [c.key, c]));

    for (const key of saved?.gone ?? []) {
      const c = record.loaded.find((k) => k.key === key);
      if (c === undefined) {
        exitUnseen++;
        continue;
      }
      exitPurses.push(c.purse ?? 0);
      exitUnsettled += (c.handed ?? []).reduce((s, h) => s + h.coins, 0);
    }

    for (const post of record.posts) {
      const body = post.body;
      if (body.kind === 'merchants-arrive') {
        if (body.trade === undefined) {
          oldMerchants++;
          continue;
        }
        const pair = `${post.villageId}|${body.key}`;
        handouts.set(pair, (handouts.get(pair) ?? 0) + body.trade.coins);
        shares.push(body.trade.coins);
        arrivals.set(post.villageId, (arrivals.get(post.villageId) ?? 0) + 1);
        stoppedKeys.add(body.key);
      } else if (body.kind === 'toll-paid') {
        tolls += body.coins;
      } else if (body.kind === 'caravan-turned') {
        turned++;
        const c = after.get(body.key) ?? record.loaded.find((k) => k.key === body.key);
        if ((c ? whole(c) : 0) < body.coins) turnedEmpty++;
      }
    }

    for (const c of saved?.caravans ?? []) {
      if (whole(c) > EPSILON) continue;
      emptyCaravanDays++;
      everEmpty.add(c.key);
      const before = prev.get(c.key);
      if (
        before !== undefined &&
        whole(before) <= EPSILON &&
        JSON.stringify(before.at) !== JSON.stringify(c.at)
      )
        emptyMapEntries++;
    }
    prev = new Map((saved?.caravans ?? []).map((c) => [c.key, structuredClone(c)]));

    for (;;) {
      const step = await advanceWorldStep(stepDeps, {
        worldDay: day,
        stepDays: STEP_DAYS,
        limit: STEP_LIMIT,
      });
      if (step.idle) break;
    }

    for (const v of await readVillages(client)) {
      const state = v.state;
      for (const e of state.caravanLedger ?? []) {
        const id = `${v.id}|${e.key}|${e.day}`;
        if (ledgerSeen.has(id)) continue;
        ledgerSeen.add(id);
        ledgerEntries++;
        const pair = `${v.id}|${e.key}`;
        ledgerByPair.set(pair, (ledgerByPair.get(pair) ?? 0) + e.coins);
        paidGross += sumGoods(e.paid);
        addGoods(bought, e.bought);
        addGoods(loaded, e.loaded);
        let own = boughtByVillage.get(v.id);
        if (own === undefined) boughtByVillage.set(v.id, (own = new Map()));
        addGoods(own, e.bought);
      }
      // ceny všech vsí od prvního dne – vypíšou se jen vsi s příjezdy karavan
      {
        let own = prices.get(v.id);
        if (own === undefined) prices.set(v.id, (own = new Map()));
        const level = state.market?.level ?? 1;
        for (const good of PRICE_GOODS) {
          const list = own.get(good) ?? [];
          list.push({ day: v.lastDay, coins: coinPriceOf(state.market?.prices, level, good) });
          own.set(good, list);
        }
        const levelList = levels.get(v.id) ?? [];
        levelList.push({ day: v.lastDay, coins: level });
        levels.set(v.id, levelList);
      }
      // svíčky dne (`burnCandles` – Martin 7. 12. 2026): vosk chybí jen kostelům (`churchCandlesLit`,
      // `VillageSummary.candles.missing`), dvorec pálí jen vosk nad roční potřebu kostelů, jinak
      // svítí loučemi. Kostel: s voskem na konci dne spálil plný díl, bez něj nejvýš včerejší
      // zásobu. Dvorec: se zásobou na konci dne nad roční potřebou kostelů plný díl, pod ní nic,
      // na ní nejvýš včerejší zásobu nad díl kostelů a roční potřebu kostelů
      const today = candlesTodayKg(state, v.lastDay);
      const reserveKg = waxNeedKg(state).churchKg;
      const waxKg = state.wares?.waxKg ?? 0;
      const before = waxPrev.get(v.id) ?? 0;
      if (today.churchKg + today.manorKg > EPSILON) {
        const totals = candles.get(v.id) ?? {
          needKg: 0,
          burnedKg: 0,
          missingKg: 0,
          missingDays: 0,
          manorNeedKg: 0,
          manorBurnedKg: 0,
          torchDays: 0,
        };
        const church = waxKg > EPSILON ? today.churchKg : Math.min(today.churchKg, before);
        totals.needKg += today.churchKg;
        totals.burnedKg += church;
        if (today.churchKg - church > EPSILON) {
          totals.missingKg += today.churchKg - church;
          totals.missingDays++;
        }
        const manor =
          waxKg > reserveKg + EPSILON
            ? today.manorKg
            : waxKg < reserveKg - EPSILON
              ? 0
              : Math.min(today.manorKg, Math.max(0, before - church - reserveKg));
        totals.manorNeedKg += today.manorKg;
        totals.manorBurnedKg += manor;
        if (today.manorKg - manor > EPSILON) totals.torchDays++;
        candles.set(v.id, totals);
      }
      waxPrev.set(v.id, waxKg);
    }
    if ((day - firstDay + 1) % 73 === 0)
      console.log(
        `  … den ${day} (${fmt((performance.now() - started) / 1000)} s): příjezdů ${shares.length}, vyúčtování ${ledgerEntries}`,
      );
  }

  const endCaravans = await base.active();
  const endVillages = await readVillages(client);
  const coinsEnd = endVillages.reduce((sum, v) => sum + (v.state.coins ?? 0), 0);
  const purse = caravanPurse();
  const handed = [...handouts.values()].reduce((s, c) => s + c, 0);
  let settledHanded = 0;
  let returned = 0;
  for (const [pair, coins] of handouts) {
    const back = ledgerByPair.get(pair);
    if (back === undefined) continue;
    settledHanded += coins;
    returned += back;
  }
  const spentNet = settledHanded - returned;
  const exitSum = exitPurses.reduce((s, c) => s + c, 0);
  const mean = (list: readonly number[]): number =>
    list.length === 0 ? 0 : list.reduce((s, c) => s + c, 0) / list.length;
  const median = (list: readonly number[]): number => {
    const sorted = [...list].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };

  console.log(`\n(a) mince za ${days} dní (${fmt((performance.now() - started) / 1000)} s)`);
  console.log(
    `  vjelo ${entered} karavan × měšec ${fmt(purse)} = ${fmt(entered * purse)} mincí; vyjelo ${exitPurses.length} (+ ${exitUnseen} bez záznamu)`,
  );
  console.log(
    `  díly zastávek ${fmt(handed)} mincí (${shares.length} příjezdů, ${stoppedKeys.size} karavan); vyúčtováno ${fmt(settledHanded)}, vráceno ${fmt(returned)}`,
  );
  console.log(
    `  kupci ve vsích utratili čistě ${fmt(spentNet)} mincí: koupili za ${fmt(paidGross)} (mincemi i zápočtem), prodali za ${fmt(paidGross - spentNet)} (zbroj, víno, náklad)`,
  );
  console.log(
    `  mýto ${fmt(tolls)}; zbytek měšce při výjezdu ${fmt(exitSum)} + nevyúčtované díly ${fmt(exitUnsettled)} odjely ze světa`,
  );
  console.log(
    `  mince vsí ${fmt(coinsStart)} → ${fmt(coinsEnd)} (Δ ${fmt(coinsEnd - coinsStart)}); mince v ruce karavan ${fmt(heldStart)} → ${fmt(held(endCaravans))}; zápisy bez dílu ${oldMerchants}`,
  );
  console.log(`(b) díl zastávky`);
  console.log(
    `  průměr ${fmt(mean(shares), 1)}, medián ${fmt(median(shares))}, nejvýš ${fmt(Math.max(0, ...shares))}; zbytek měšce při výjezdu průměr ${fmt(mean(exitPurses), 1)}, medián ${fmt(median(exitPurses))}, s 0 mincemi ${exitPurses.filter((c) => c <= EPSILON).length} z ${exitPurses.length}`,
  );
  console.log(`  vyúčtování ${ledgerEntries}; koupeno: ${goodsLine(bought)}`);
  console.log(`  naloženo do nákladu: ${goodsLine(loaded)}`);
  for (const [id, own] of boughtByVillage)
    console.log(
      `  ${names.get(id) ?? id}: příjezdů ${arrivals.get(id) ?? 0}, koupeno ${goodsLine(own)}`,
    );

  const top = [...arrivals].sort((a, b) => b[1] - a[1])[0];
  console.log(
    `(c) ceny v mincích (výchozí: ${PRICE_GOODS.map((g) => `${g} ${fmt(coinPriceOf(undefined, 1, g), 4)}`).join(', ')})`,
  );
  for (const [id, count] of [...arrivals].sort((a, b) => b[1] - a[1])) {
    const own = prices.get(id) ?? new Map<TradeGood, PricePoint[]>();
    const mark = top !== undefined && top[0] === id ? ' – nejvíc příjezdů' : '';
    console.log(`  ${names.get(id) ?? id} (${count} příjezdů)${mark}:`);
    for (const good of PRICE_GOODS) {
      const list = own.get(good) ?? [];
      const first = list[0];
      const last = list[list.length - 1];
      const max = list.reduce<PricePoint | undefined>(
        (best, p) => (best === undefined || p.coins > best.coins ? p : best),
        undefined,
      );
      if (!first || !last || !max) continue;
      console.log(
        `    ${good}: první ${fmt(first.coins, 4)}, poslední ${fmt(last.coins, 4)}, nejvýš ${fmt(max.coins, 4)} (${dateLabel(max.day)})`,
      );
    }
    const lv = levels.get(id) ?? [];
    console.log(
      `    hladina ${fmt(lv[0]?.coins ?? 1, 2)} → ${fmt(lv[lv.length - 1]?.coins ?? 1, 2)}, nejvýš ${fmt(Math.max(1, ...lv.map((p) => p.coins)), 2)}`,
    );
  }

  console.log(`(d) svíčky (kg vosku za ${days} dní; vosk chybí jen kostelům, dvorec jinak louče)`);
  let need = 0;
  let burned = 0;
  let missing = 0;
  let manorNeed = 0;
  let manorBurned = 0;
  for (const [id, t] of candles) {
    need += t.needKg;
    burned += t.burnedKg;
    missing += t.missingKg;
    manorNeed += t.manorNeedKg;
    manorBurned += t.manorBurnedKg;
    const end = endVillages.find((v) => v.id === id)?.state.wares?.waxKg ?? 0;
    console.log(
      `  ${names.get(id) ?? id}: kostely potřeba ${fmt(t.needKg, 2)}, spáleno ${fmt(t.burnedKg, 2)}, chybí ${fmt(t.missingKg, 2)} (${t.missingDays} dní bez svíček); dvorec svíčky ${fmt(t.manorBurnedKg, 2)} z ${fmt(t.manorNeedKg, 2)} (${t.torchDays} dní louče); zásoba na konci ${fmt(end, 2)}`,
    );
  }
  console.log(
    `  celkem kostely potřeba ${fmt(need, 2)}, spáleno ${fmt(burned, 2)}, chybí ${fmt(missing, 2)}; dvorce svíčky ${fmt(manorBurned, 2)} z ${fmt(manorNeed, 2)}; vsí bez potřeby ${endVillages.length - candles.size}`,
  );
  console.log(`(e) prázdná ruka`);
  console.log(
    `  otočení na mýtě ${turned}, z toho bez mincí na mýto ${turnedEmpty}; karavan s prázdným měšcem ${everEmpty.size}, dní karavan s prázdným měšcem ${emptyCaravanDays}, vjezdů na mapu s prázdným měšcem ${emptyMapEntries}`,
  );

  await locks.close();
  await db.$client.end();
  await client.end();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
