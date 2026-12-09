import { describe, expect, it } from 'vitest';
import { dateOfDayIndex } from '../../domain/calendar';
import { goldenWorld } from '../../domain/village/core/__tests__/village-golden-fixture';
import type { VillageEvent } from '../../domain/village/core/inbox';
import { advanceVillage } from '../../domain/village/core/simulate';
import { fordsClosedOn } from '../../domain/village/disasters/ford-closure';
import { COIN_GOOD, TRADE_GOODS, isPeopleGood } from '../../domain/village/trade/goods';
import { villageGoodStock } from '../../domain/village/trade/trade';
import type {
  CaravanLedgerEntry,
  ChronicleEvent,
  VillageMail,
  VillageState,
} from '../../domain/village/types';
import type { GridCell } from '../../domain/village/people/world-grid';
import { straightMapPath } from '../../domain/war/patrol-path';
import type { PatrolPoint } from '../../domain/war/patrol-types';
import {
  CARAVAN_COST_EPSILON,
  caravanGraph,
  caravanPlanNet,
  caravanPointCell,
  cellCaravanFlow,
  planCaravanRoute,
  trailFords,
  trailStops,
  type CaravanMapFacts,
  type CaravanWorldView,
} from '../../domain/world';
import { caravanStopGain } from '../caravan-trade';
import type { CaravanMapRow, MerchantCaravan } from '../caravans';
import {
  CARAVAN_DAY_COINS,
  caravanMapMilliDays,
  stepCaravans,
  type StepCaravansDeps,
} from '../step-caravans';
import { InMemoryVillages } from './in-memory-villages';
import { CaravanInbox, InMemoryCaravans } from './in-memory-caravans';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { coinsOfWorld } from './market-world';

// Dva roky karavan, mýta a mostu (plán mostů, mýta a karavan 2026-12-04 – Úloha 21; markets.md – Co
// se ověří): svět 1, tři vsi zlatého otisku po dnech se světem dálkových karavan v paměti a poštou
// po každém dni (svět karavan zapíše den dřív než vsi). Ves T stojí na brodu řeky kostry (spojení
// −3,0,E) a její hlídka na stezce vybírá mýto 15 mincí (patrols.md – Rozhodnutí plánu 6), po roce má most přes brod (fakta mapy `fordBridges` jako souhrn
// vsi – `trailFordsBridged` hlídá bridge-build.test.ts); ves S stojí na témže spojení bez mýta; ves V
// na vedlejší stezce, kudy žádná nejlevnější cesta mezi branami nevede (tok 0). Seed počasí mapy T
// (ves i svět karavan) `FLOOD_SEED` má povodeň v obou rocích – vynucená voda v prvním roce i zkouška
// mostu ve druhém. Kontrolní běhy jen světa karavan: bez mostu, bez povodně, bez mýta,
// po kouscích a se ziskem zastávek bez vyúčtování. Pomalý test (`packages/game/slow-tests.ts`).

const WORLD_SEED = 1;
// místa po odvodnění kotlinou k průlomům v horách (plán hranice po horách, 9. 12. 2026): dřív
// T (54, −13), S (52, −13), V (67, −13) – řeky kostry tekly na jih a T stála na brodu spojení
// 2,−1,E; nové řeky ho nepřechází, T je teď na brodu spojení −3,0,E (tok ≈ 29,7 karavany ročně –
// dřív ≈ 19,1), S o mapu dál na témže spojení (bez brodu), V beze změny (tok 0 i po odvodnění).
// Po doladění řek (Úloha 8, 9. 12. 2026) mapa (−51, 6) řeku nemá – T je zase na spojení 2,−1,E, na
// brodu (57, −13) (tok ≈ 18,8 karavany ročně), S vedle (56, −13) bez brodu, V beze změny.
// Zisk zastávek T a S (`caravanStopGain`) zdraží objížďku karavaně, která T a S ještě nenavštívila
// – v prvních týdnech až o ≈ 20 mincí, po ≈ 100 dnech o méně než 6 – a rozhodnutí u mýta se se ziskem
// mění (karavana počítá náklady i zisky); kontrola měšce níž proto porovnává se světem se stejným
// ziskem zastávek (`foreignLedgers`), ne se světem bez vyúčtování
const T_CELL: GridCell = { x: 57, y: -13 };
const S_CELL: GridCell = { x: 56, y: -13 };
const V_CELL: GridCell = { x: 67, y: -13 };
// mýto ≈ dřívější 3 mince × tempo výprav (mapa ≈ 5,2 dne místo dne – markets.md, Tempo výprav):
// objížďka je ≈ 5× dražší, s 3 mincemi by se neotočil nikdo
const TOLL = 15;
// seed, jehož povodně padnou na příjezdy karavan k T i tempem výprav (dřív 9 – karavany tehdy
// přijížděly jindy; hledání v obou rocích – skript mimo repo, 5. 12. 2026); sníh (travel.md – Sníh,
// Martin 7. 12. 2026) karavany v zimě zdrží a u brodu T za povodní 245 už žádná nečekala – 192
// (hledání skriptem mimo repo, 7. 12. 2026; vyhoví i 184, jeho první povodeň je ale v březnu); na
// novém místě T (výš, 9. 12. 2026) 151 – povodně padnou na příjezdy karavan k T v obou rocích
// (vyhoví i 160 a 270; hledání skriptem mimo repo); s branami podle masky hor (9. 12. 2026) přijíždějí
// karavany k T jindy – za povodní 151 (13.–15. 7. 523, 2.–4. 7. 524) žádná nejede, karavany bez
// povodně dojedou k T 27. 6. a 4. 8. 523, 28. 6. a 6. 8. 524 – 270 (ze 151, 160 a 270 jediný, jehož
// povodně v obou rocích padnou na příjezd karavany k T; ověřeno skriptem mimo repo); na T (57, −13)
// po doladění řek 136 – karavany bez povodně a mýta dojedou k T i 6. 8. 523 a 7. 3. 524 (dny 8618
// a 8832), oba za povodně 136 (hledání skriptem mimo repo; vyhoví i 23 – ale druhý rok jen bez mýta)
const FLOOD_SEED = 136;
const DAYS = 730;
const CHUNK = 90;
/** Šum plovoucí čárky u zboží v kg. */
const EPS = 1e-6;

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;
const T_KEY = cellKey(T_CELL);

type Id = 't' | 's' | 'v';

interface Side {
  id: Id;
  name: string;
  cell: GridCell;
  state: VillageState;
  pending: VillageEvent[];
  /** Události schránky ve dni, kdy je ves použila – přehrají se v dopočtu po kouscích. */
  events: VillageEvent[];
}

interface CaravanCase {
  toll: number;
  weatherSeed: number | null;
  /** Den, od kterého stojí most přes brod T (fakta mapy); bez mostu Infinity. */
  bridgeDay: number;
}

/**
 * Mapy se sídly pro svět karavan v den `day` – vsi T, S a V se stezkou kostry; `ledgerOf` –
 * vyúčtování kupců karavan ze stavu vsi (souhrn – plán kupecké ekonomiky, Úloha 2b).
 */
function rowsOn(
  c: CaravanCase,
  day: number,
  ledgerOf: (id: Id) => CaravanLedgerEntry[] | undefined = () => undefined,
): CaravanMapRow[] {
  const row = (id: Id, cell: GridCell, extra: Partial<CaravanMapRow> = {}): CaravanMapRow => {
    const ledger = ledgerOf(id);
    return {
      cell,
      settlementId: `sídlo-${id}`,
      weatherSeed: null,
      villages: [
        {
          id,
          asleep: false,
          caravanFacts: { milliDays: 1000, fordBridges: id === 't' && day >= c.bridgeDay },
          ...(ledger ? { ledger: structuredClone(ledger) } : {}),
        },
      ],
      ...extra,
    };
  };
  return [row('t', T_CELL, { weatherSeed: c.weatherSeed }), row('s', S_CELL), row('v', V_CELL)];
}

/**
 * Hlídka vsi T s poplatkem `toll` v obou směrech uprostřed cesty karavan po mapě T (krajina se tu
 * nezjišťuje – cesta je úsečka mezi stranami k sousedním mapám spojení), dohled v otevřené krajině.
 */
function tPatrol(toll: number): PatrolPoint {
  const edge = [...caravanGraph(WORLD_SEED).edges.values()].find((e) =>
    e.path.some((c) => cellKey(c) === T_KEY),
  )!;
  const i = edge.path.findIndex((c) => cellKey(c) === T_KEY);
  const [a, b] = straightMapPath(T_CELL, edge.path[i - 1]!, edge.path[i + 1]!);
  return testPatrol({
    journeyId: 'hlídka-t',
    homeVillageId: 't',
    cell: T_CELL,
    feeCoins: toll,
    pos: { x: (a!.x + b!.x) / 2, z: (a!.z + b!.z) / 2 },
  });
}

interface CaravanRun {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  deps: StepCaravansDeps;
}

/** Svět karavan v paměti; mýto mapy T vybírá hlídka vsi T (`tPatrol`), je-li `c.toll` > 0. */
function caravanRun(c: CaravanCase): CaravanRun {
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const patrols = new InMemoryPatrols();
  if (c.toll > 0) {
    const patrol = tPatrol(c.toll);
    patrols.rows.set(patrol.key, JSON.stringify(patrol));
  }
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    patrols,
    worldSeed: WORLD_SEED,
    cellLandscape: () => Promise.resolve(null),
    streamFords: new Map(),
  };
  return { caravans, inbox, deps };
}

/**
 * Svět karavan bez vsí – kroky v dny `steps`; mapy se sídly dne `rowsOf` (výchozí fakta mapy podle
 * dne kroku bez vyúčtování kupců).
 */
async function caravansOnly(
  c: CaravanCase,
  steps: readonly number[],
  rowsOf: (day: number) => CaravanMapRow[] = (day) => rowsOn(c, day),
): Promise<CaravanRun> {
  const run = caravanRun(c);
  for (const day of steps) {
    run.caravans.rows = rowsOf(day);
    await stepCaravans(run.deps, day);
  }
  return run;
}

/**
 * Mapy `rows` s vyúčtováním přepsaným na cizí kupce (klíč, který žádná karavana nemá): zisk zastávek
 * (`caravanStopGain`) i ceny ve vsích (`CaravanLedgerEntry.prices`) beze změny, ale žádná karavana
 * nic nevyúčtuje (`settleHanded`) – mince ani náklad se jí do měšce nevrátí.
 */
function foreignLedgers(rows: readonly CaravanMapRow[]): CaravanMapRow[] {
  return rows.map((r) => ({
    ...r,
    villages: r.villages.map((v) =>
      v.ledger ? { ...v, ledger: v.ledger.map((e) => ({ ...e, key: `cizí-${e.key}` })) } : v,
    ),
  }));
}

/** Zápisy vsi `id` druhu `kind`. */
function postsOf(run: CaravanRun, id: Id, kind: string): VillageEvent[] {
  return run.inbox.events
    .filter((e) => e.villageId === id && e.body.kind === kind)
    .map((e, i) => ({ id: e.ref, seq: i, villageId: e.villageId, day: e.day, body: e.body }));
}

/** Den první zprávy z mapy T (zastávka, mýto nebo otočení) podle klíče karavany. */
function tDays(run: CaravanRun): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of run.inbox.events) {
    if (e.villageId !== 't' || !('key' in e.body)) continue;
    const key = e.body.key;
    out.set(key, Math.min(out.get(key) ?? Infinity, e.day));
  }
  return out;
}

/**
 * Pohled kupců, kteří znají jen mýto `tToll` mapy T (jinde 0) – cena objížďky mapy T bez ohledu na
 * paměť kupců; se ziskem zastávek z vyúčtování vsí (`caravanStopGain`; markets.md – Zisk karavany)
 * kromě vsí `visited`, kde karavana na této cestě už nakoupila – jako krok (`CaravanRun.viewOf`).
 */
function freeView(
  rows: readonly CaravanMapRow[],
  visited: ReadonlySet<string> = new Set(),
  tToll = 0,
): CaravanWorldView {
  const facts = new Map<string, CaravanMapFacts>(
    rows.map((r) => [
      cellKey(r.cell),
      {
        // čas mapy jako krok – tempem výprav z faktů vsi (`caravanMapMilliDays`), ne poměr
        milliDays: caravanMapMilliDays(r),
        fordBridges: r.villages[0]!.caravanFacts!.fordBridges,
      },
    ]),
  );
  const gains = new Map<string, number>(
    rows.map((r) => [
      cellKey(r.cell),
      r.villages.reduce(
        (n, v) =>
          n + (!v.asleep && v.caravanFacts && !visited.has(v.id) ? caravanStopGain(v.ledger) : 0),
        0,
      ),
    ]),
  );
  return {
    worldSeed: WORLD_SEED,
    dayCoins: CARAVAN_DAY_COINS,
    facts: (c) => facts.get(cellKey(c)) ?? null,
    knownToll: (c) => (cellKey(c) === T_KEY ? tToll : 0),
    gain: (c) => gains.get(cellKey(c)) ?? 0,
  };
}

/**
 * Mýto mapy T, nad kterým se karavana `c` (vjíždí na mapu T) otočí a objede proti cestě dál
 * (markets.md – Mýto a cesty karavan; Rozhodnutí plánu 5) – čistou cenou se ziskem zastávek
 * (`caravanPlanNet`; Zisk karavany, 7. 12. 2026): objížďka, která vynechá T a S, ztratí jejich zisk.
 * Cesta dál s mýtem `TOLL` na mapě T jako v kroku (`decideAtToll`) – hlídka ho vybere při každém
 * průjezdu: nejlevnější cesta bez mýta smí vést přes T dvakrát (dojede k uzlu za T a vrátí se přes
 * T – karavana caravan:521:14 po hranici podle masky hor, 9. 12. 2026), s mýtem by platila dvakrát
 * a pojede jinudy – rozdíl objížďky a cesty bez mýta tak mez není. Mez z cesty s mýtem: `TOLL` +
 * (objížďka − cesta dál) / počet průjezdů T na ní – nad `TOLL` zaplatí, pod ním se otočí (znaménko
 * vždy jako krok, hodnota přesně, dokud se s jiným mýtem nezmění nejlevnější cesta dál). null –
 * karavana právě nevjíždí na mapu T.
 */
function turnLimit(c: MerchantCaravan, rows: readonly CaravanMapRow[]): number | null {
  const cell = caravanPointCell(WORLD_SEED, c.at);
  if (cell === null || cellKey(cell) !== T_KEY) return null;
  const visited = new Set([
    ...Object.keys(c.settled ?? {}),
    ...(c.handed ?? []).map((h) => h.villageId),
  ]);
  const on = planCaravanRoute(freeView(rows, visited, TOLL), c.at, c.toGate);
  const turn = planCaravanRoute(freeView(rows, visited), c.at, c.toGate, {
    cell: T_CELL,
    turnBack: true,
  });
  if (on === null) return null;
  if (turn === null) return Infinity;
  const passes = Math.max(1, Math.round(on.tollCoins / TOLL));
  return TOLL + (caravanPlanNet(turn) - caravanPlanNet(on)) / passes;
}

function nonFinite(value: unknown, path = 'stav'): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : path;
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const found = nonFinite(v, `${path}.${k}`);
      if (found) return found;
    }
  }
  return null;
}

/** Záporná zásoba vsi (zboží bez lidí), zásoba jídla nebo náklad kupce; nic = null. */
function negativeStock(s: VillageState): string | null {
  if (!(s.storesKg >= -EPS)) return `storesKg: ${s.storesKg}`;
  for (const good of TRADE_GOODS) {
    if (isPeopleGood(good)) continue;
    const stock = villageGoodStock(s, good, s.lastDay);
    if (!(stock >= -EPS)) return `${good}: ${stock}`;
  }
  for (const v of s.market?.visitors ?? []) {
    for (const [good, n] of Object.entries(v.goods)) {
      if (!((n ?? 0) >= -EPS)) return `${v.key}.${good}: ${n}`;
    }
  }
  return null;
}

/** První rozdíl dvou stavů (po JSON) jako cesta a hodnoty; shoda = null. */
function firstDifference(a: unknown, b: unknown, path = 'stav'): string | null {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return `${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const found = firstDifference(left[key], right[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

type Held = Extract<ChronicleEvent, { kind: 'market-held' }>;

describe('dva roky karavan, mýta a mostu (markets.md – Co se ověří; plán mostů – Úloha 21)', () => {
  it('mýto platí, kdo nemá levnější objížďku; povodeň zdrží jen bez mostu; mince jen od kupců a z mýta; po kouscích týž stav', async () => {
    const world = goldenWorld();
    const start = world.start.lastDay;
    const end = start + DAYS;
    const bridgeDay = start + 366;
    const main: CaravanCase = { toll: TOLL, weatherSeed: FLOOD_SEED, bridgeDay };

    // místa: T na brodu řeky kostry spojení s karavanami, S na témže spojení, V na vedlejší stezce
    const edge = [...caravanGraph(WORLD_SEED).edges.values()].find((e) =>
      e.path.some((c) => cellKey(c) === T_KEY),
    )!;
    const tIndex = edge.path.findIndex((c) => cellKey(c) === T_KEY);
    expect(trailFords(WORLD_SEED, edge.connection)).toContain(tIndex);
    expect(edge.path.some((c) => cellKey(c) === cellKey(S_CELL))).toBe(true);
    const flowT = cellCaravanFlow(WORLD_SEED, T_CELL)!.caravansPerYear;
    expect(flowT).toBeGreaterThan(10);
    expect(cellCaravanFlow(WORLD_SEED, V_CELL)?.caravansPerYear).toBe(0);
    // povodeň mapy T v prvním roce (bez mostu) i ve druhém (s mostem)
    const closed = (from: number, to: number): number[] => {
      const days: number[] = [];
      for (let d = from; d <= to; d++) if (fordsClosedOn(FLOOD_SEED, d)) days.push(d);
      return days;
    };
    const flood1 = closed(start + 1, bridgeDay - 1);
    const flood2 = closed(bridgeDay, end);
    expect(flood1.length).toBeGreaterThan(0);
    expect(flood2.length).toBeGreaterThan(0);

    // tři vsi zlatého otisku s obilím na prodej karavanám (zásoba nad pojistku dvou let)
    const village = (id: Id, name: string, cell: GridCell, seedShift: number): Side => {
      const s = structuredClone(world.start);
      s.seed += seedShift;
      s.storesKg += 20_000;
      s.merchantStops = trailStops(WORLD_SEED, cell);
      s.merchantsFromInbox = start + 1;
      if (id === 't') s.weatherSeed = FLOOD_SEED;
      expect(s.merchantStops.length).toBeGreaterThan(0);
      return { id, name, cell, state: s, pending: [], events: [] };
    };
    const t = village('t', 'Brodek', T_CELL, 0);
    const s = village('s', 'Stezka', S_CELL, 1);
    const v = village('v', 'Výspa', V_CELL, 2);
    const sides = [t, s, v];
    const initial = new Map(sides.map((x) => [x.id, structuredClone(x.state)]));
    const villages = new InMemoryVillages();
    const store = (side: Side): void => {
      villages.records.set(side.id, {
        id: side.id,
        settlementId: `sídlo-${side.id}`,
        name: side.name,
        state: side.state,
        version: 0,
      });
    };
    sides.forEach(store);

    const run = caravanRun(main);
    let posted = 0;
    let seq = 0;
    const deliver = (side: Side, event: Omit<VillageEvent, 'seq'>): void => {
      // ves, která už den zprávy prožila, ji použije v příští den (jako market-neighbours-years)
      const e: VillageEvent = {
        ...event,
        seq: ++seq,
        day: Math.max(event.day, side.state.lastDay + 1),
      };
      side.pending.push(e);
      side.events.push(e);
    };
    const deliverMails = (mails: readonly VillageMail[]): void => {
      for (const mail of mails) {
        const target = sides.find((x) => x.id === mail.villageId);
        if (!target)
          throw new Error(`Zpráva do neznámé vsi ${mail.villageId} (${mail.body.kind}).`);
        deliver(target, {
          id: mail.ref,
          villageId: mail.villageId,
          day: mail.day,
          body: mail.body,
        });
      }
    };

    let coins = await coinsOfWorld({ villages });
    const limits: { key: string; day: number; kind: 'paid' | 'turned'; limit: number }[] = [];
    let hungerDeaths = 0;
    let deaths = 0;
    const grainSold = new Map<string, number>();
    const tollByYear = new Map<number, { coins: number; paid: number; turned: number }>();
    const merchants = new Map<Id, number>(sides.map((x) => [x.id, 0]));
    // měšec karavan (plán kupecké ekonomiky – Úloha 2b): díly zastávek vsím a mince vrácené
    // vyúčtováním při odjezdu kupců
    const handedTo = new Map<Id, number>(sides.map((x) => [x.id, 0]));
    const returnedBy = new Map<Id, number>(sides.map((x) => [x.id, 0]));
    // mapy dne s vyúčtováním cizích kupců – kontrolní svět se stejným ziskem zastávek (níž)
    const foreignRows = new Map<number, CaravanMapRow[]>();

    for (let day = start + 1; day <= end; day++) {
      // svět karavan – den dřív než vsi (zápisy do schránek vsí na mapách s fakty dne; vyúčtování
      // kupců ze stavu vsí po včerejšku – jako souhrn)
      const rows = rowsOn(main, day, (id) => sides.find((x) => x.id === id)!.state.caravanLedger);
      run.caravans.rows = rows;
      foreignRows.set(day, foreignLedgers(rows));
      const before = new Map(
        (await run.caravans.active()).map((c): [string, MerchantCaravan] => [c.key, c]),
      );
      await stepCaravans(run.deps, day);
      const fresh = run.inbox.events.slice(posted);
      posted = run.inbox.events.length;
      let tollToday = 0;
      let sharesToday = 0;
      for (const e of fresh) {
        const side = sides.find((x) => x.id === e.villageId)!;
        expect(e.day, e.ref).toBe(day);
        deliver(side, { id: e.ref, villageId: e.villageId, day: e.day, body: e.body });
        if (e.body.kind === 'merchants-arrive') {
          merchants.set(side.id, merchants.get(side.id)! + 1);
          // každá zastávka dostane díl měšce (plán kupecké ekonomiky – Rozhodnutí plánu 5)
          expect(e.body.trade, e.ref).toBeDefined();
          const coins = e.body.trade!.coins;
          expect(Number.isInteger(coins) && coins >= 0, e.ref).toBe(true);
          sharesToday += coins;
          handedTo.set(side.id, handedTo.get(side.id)! + coins);
        }
        if (e.body.kind !== 'toll-paid' && e.body.kind !== 'caravan-turned') continue;
        // mýto jen ve vsi T, vždy celé a jen od karavany, která právě vjíždí na mapu T
        expect(e.villageId).toBe('t');
        expect(e.body.coins).toBe(TOLL);
        if (e.body.kind === 'toll-paid') tollToday += e.body.coins;
        const caravan = before.get(e.body.key);
        const limit = caravan ? turnLimit(caravan, rows) : null;
        expect(limit, `${e.body.key} den ${day - start}`).not.toBeNull();
        limits.push({
          key: e.body.key,
          day: day - start,
          kind: e.body.kind === 'toll-paid' ? 'paid' : 'turned',
          limit: limit!,
        });
      }
      // v povodeň bez mostu karavana na mapu T nevjede (čeká u brodu), s mostem ano
      if (day < bridgeDay && fordsClosedOn(FLOOD_SEED, day)) {
        expect(fresh.filter((e) => e.villageId === 't')).toHaveLength(0);
      }

      let departedToday = 0;
      for (const side of sides) {
        const due = side.pending.filter((e) => e.day <= day);
        side.pending = side.pending.filter((e) => e.day > day);
        const prev = side.state;
        const next = advanceVillage(prev, day, world.obstacles, world.landscape, due);
        const mails = next.outbox ?? [];
        delete next.outbox;
        side.state = next;
        deliverMails(mails);

        // mince vsi: jen tržní den s kupci a mýto v T
        const held = next.chronicle.filter(
          (e): e is Held => e.kind === 'market-held' && e.day === day,
        );
        const fromMerchants = held.reduce(
          (n, h) => n + (h.bought[COIN_GOOD] ?? 0) - (h.sold[COIN_GOOD] ?? 0),
          0,
        );
        const toll = side === t ? tollToday : 0;
        expect((next.coins ?? 0) - (prev.coins ?? 0), `${side.name} den ${day - start}`).toBe(
          fromMerchants + toll,
        );
        for (const visitor of next.market?.visitors ?? []) {
          expect(visitor.merchant, `${side.name} – jen kupci karavan`).toBe(true);
          // kupec karavany s dílem měšce – mince v ruce (plán kupecké ekonomiky – Úloha 2a)
          expect(visitor.caravanCoins, visitor.key).toBeDefined();
          expect(visitor.goods[COIN_GOOD] ?? 0).toBeGreaterThanOrEqual(0);
        }
        for (const entry of next.caravanLedger ?? []) {
          if (entry.day !== day) continue;
          expect(entry.coins, entry.key).toBeGreaterThanOrEqual(0);
          departedToday += entry.coins;
          returnedBy.set(side.id, returnedBy.get(side.id)! + entry.coins);
        }
        for (const h of held) {
          const year = dateOfDayIndex(day).year;
          const k = `${side.id}:${year}`;
          grainSold.set(k, (grainSold.get(k) ?? 0) + (h.sold.grain ?? 0));
        }
        for (const e of next.chronicle) {
          if (e.day !== day || e.kind !== 'death') continue;
          deaths++;
          if (e.cause === 'hunger') hungerDeaths++;
        }
        expect(next.coins ?? 0).toBeGreaterThanOrEqual(0);
        if ((day - start) % 30 === 0 || day === end) {
          expect(nonFinite(next), side.name).toBeNull();
          expect(negativeStock(next), side.name).toBeNull();
        }
      }
      if (t.state.toll) tollByYear.set(t.state.toll.year, { ...t.state.toll });

      // mince světa (vsi a kupci na trzích) přibývají díly měšců karavan a mýtem T, ubývají
      // odjezdem kupců (vyúčtování) – mezi vsí a kupcem se jen přesouvají
      sides.forEach(store);
      const next = await coinsOfWorld({ villages });
      expect(next - coins, `den ${day - start}`).toBe(sharesToday - departedToday + tollToday);
      coins = next;
    }

    // mýto: platí karavana, které by objížďka stála aspoň mýto, otočí se ta s levnější objížďkou
    const paid = limits.filter((l) => l.kind === 'paid');
    const turned = limits.filter((l) => l.kind === 'turned');
    expect(paid.length).toBeGreaterThan(0);
    expect(turned.length).toBeGreaterThan(0);
    for (const l of paid) expect(l.limit, l.key).toBeGreaterThan(TOLL - CARAVAN_COST_EPSILON);
    for (const l of turned) expect(l.limit, l.key).toBeLessThan(TOLL);
    const tollCoins = [...tollByYear.values()].reduce((n, y) => n + y.coins, 0);
    expect(tollCoins).toBe(paid.length * TOLL);
    expect([...tollByYear.values()].reduce((n, y) => n + y.turned, 0)).toBe(turned.length);

    expect(hungerDeaths).toBe(0);

    // kontrolní běhy jen světa karavan (bez vsí – bez vyúčtování)
    const daily = Array.from({ length: DAYS }, (_, i) => start + 1 + i);
    const plain = await caravansOnly(main, daily);
    const noBridge = await caravansOnly({ ...main, bridgeDay: Infinity }, daily);
    const noFlood = await caravansOnly({ ...main, weatherSeed: null }, daily);
    const free = await caravansOnly({ toll: 0, weatherSeed: null, bridgeDay: Infinity }, daily);
    // krok po dnech = najednou (kroky jen tam, kde se mění fakta – most)
    const chunked = await caravansOnly(main, [start + 1, bridgeDay - 1, end]);
    const sortedPosts = (r: CaravanRun): unknown =>
      json([...r.inbox.events].sort((a, b) => (a.ref < b.ref ? -1 : 1)));
    expect(firstDifference(sortedPosts(chunked), sortedPosts(plain))).toBeNull();
    expect(json(await chunked.caravans.active())).toEqual(json(await plain.caravans.active()));
    expect(await chunked.caravans.knownTolls()).toEqual(await plain.caravans.knownTolls());
    expect(chunked.caravans.worldRow).toEqual(plain.caravans.worldRow);
    // vyúčtování vrací mince do měšců a náklad s nákupními cenami (Úloha 3b), cesty karavan ani mýto
    // ale nemění (měšec je vždy nad mýtem T) – svět se vsemi = svět bez vsí se stejným ziskem
    // zastávek a cenami, kde vyúčtovali cizí kupci (`foreignLedgers`), až na díly, měšce a náklad.
    // Ne svět bez vyúčtování (`plain`): zisk zastávek T a S zdraží objížďku karavaně, která T a S
    // ještě nenavštívila (objížďka je vynechá), a karavana se u mýta smí rozhodnout jinak – počítá
    // náklady i zisky (markets.md – Zisk karavany, 7. 12. 2026); taková kontrola dřív prošla jen díky
    // rezervě otočené karavany (návrh Clauda, 9. 12. 2026 – technika testu, ne pravidlo hry)
    const sameGain = await caravansOnly(main, daily, (day) => foreignRows.get(day)!);
    const withoutPurse = (r: CaravanRun, list: MerchantCaravan[]): unknown => {
      const posts = json([...r.inbox.events].sort((a, b) => (a.ref < b.ref ? -1 : 1))) as {
        body: Record<string, unknown>;
      }[];
      for (const e of posts) delete e.body.trade;
      const caravans = json(list) as Record<string, unknown>[];
      for (const c of caravans) {
        for (const k of ['purse', 'cargo', 'costs', 'handed', 'settled']) delete c[k];
      }
      return { posts, caravans };
    };
    expect(
      firstDifference(
        withoutPurse(sameGain, await sameGain.caravans.active()),
        withoutPurse(run, await run.caravans.active()),
      ),
    ).toBeNull();

    // povodeň: bez mostu karavany u brodu T čekají (v obou letech), s mostem ve druhém roce projedou
    const tMain = tDays(run);
    const tNoFlood = tDays(noFlood);
    const tNoBridge = tDays(noBridge);
    const delays = (a: Map<string, number>): { key: string; day: number; delay: number }[] =>
      [...a]
        .filter(([key, day]) => tNoFlood.has(key) && tNoFlood.get(key)! < day)
        .map(([key, day]) => ({ key, day: day - start, delay: day - tNoFlood.get(key)! }));
    const delayed = delays(tMain);
    const delayedNoBridge = delays(tNoBridge);
    expect(delayed.length).toBeGreaterThan(0);
    expect(delayed.every((d) => d.day < bridgeDay - start)).toBe(true);
    expect(delayedNoBridge.some((d) => d.day >= bridgeDay - start)).toBe(true);
    const overBridge = [...tMain.values()].filter((d) => flood2.includes(d));
    expect(overBridge.length).toBeGreaterThan(0);
    for (const r of [noBridge]) {
      expect([...tDays(r).values()].filter((d) => fordsClosedOn(FLOOD_SEED, d))).toEqual([]);
    }

    // V na vedlejší stezce kupce skoro nemá – bez mýta žádné, s mýtem jen karavany, které T objely
    const arrivalsOf = (r: CaravanRun, id: Id): number => postsOf(r, id, 'merchants-arrive').length;
    expect(arrivalsOf(free, 'v')).toBe(0);
    const avoidedT = arrivalsOf(free, 't') - arrivalsOf(run, 't');
    expect(merchants.get('v')).toBeLessThanOrEqual(Math.max(0, avoidedT));
    // S na témže spojení – bez mýta T tolik karavan jako T
    expect(Math.abs(arrivalsOf(free, 's') - arrivalsOf(free, 't'))).toBeLessThanOrEqual(2);

    // dopočet po kouscích (T a S po 90 dnech, události schránek z denní pošty) = po dnech
    const inParts = (side: Side): VillageState => {
      let state = initial.get(side.id)!;
      const stops = new Set<number>([end]);
      for (let d = start + CHUNK; d < end; d += CHUNK) stops.add(d);
      for (const to of [...stops].sort((a, b) => a - b)) {
        state = advanceVillage(state, to, world.obstacles, world.landscape, side.events);
        delete state.outbox;
        state = JSON.parse(JSON.stringify(state)) as VillageState;
      }
      return state;
    };
    expect(firstDifference(json(inParts(t)), json(t.state))).toBeNull();
    expect(firstDifference(json(inParts(s)), json(s.state))).toBeNull();

    // Jídlo kupců jako ostatní zboží (plán kupecké ekonomiky 2026-12-06 – Úloha 1b; návrh Clauda –
    // Otázka 1 bez odpovědi – od 7. 12. 2026 prodá, níž): ves kupcům maso, sýr ani luštěniny zvlášť
    // nenabízí, kupci si vezmou obilí. Obilí prodané kupcům T 1 752 → 1 879 kg (523) a 1 081 → 1 408 kg (524), S 1 910 → 1 998
    // a 1 712 → 2 118 kg; mince na konci T 542 → 523, S 116 → 103 (obilí na tutéž energii je levnější
    // než maso); zásoby obilí T 36 559 → 36 542 kg, S 35 087 → 34 970 kg (maso a sýr si vsi nechají).
    // Měšec karavany (plán kupecké ekonomiky – Úloha 2b): kupci přijedou s dílem měšce a vrátí ho
    // vyúčtováním – T dostala za 2 roky díly 73 551 mincí a vráceno je 73 463, S 85 415 a 85 312
    // (kupci utratí jen ≈ 90–100 mincí – vsi prodávají hlavně obilí na cestu). Proti měšci bez dna
    // (týž HEAD bez úlohy, 7. 12. 2026): obilí T (523) 1 879 → 1 880 kg, ostatní roky a S beze změny;
    // mince na konci T 522 → 523, světa 625 → 626; mýta (16 + 12 + 1 zaplacených, 0 + 6 + 1 otočení)
    // a příjezdy kupců (T 29, S 37) beze změny – měšec je u mýta T vždy nad mýtem.
    // Náklad karavany (Úloha 3b – díl nosnosti, náklad mezi vsi mapy, nákupní ceny): čísla tohoto
    // výpisu proti témuž HEAD bez úlohy (7. 12. 2026) beze změny – kupci v T a S naloží jen pár
    // kožešin (nákupní cena ≈ 0,12 mince za kus) a mince vsí se nezmění (cestou je nikdo nekoupí);
    // vsi prodávají hlavně obilí na cestu, které do nákladu nejde.
    // Otroci karavany nesou a jedí (Úloha 4): vsi testu otroky nenabízejí (nabídka otroků je jen
    // od hráče – `slavesForSale`), karavany tu tedy otroky nemají – výpis se úlohou nemění (po svíčkách
    // – Úloha 5a: příjezdy T 29, S 37; mince na konci T 516, S 98, svět 614; 7. 12. 2026).
    // Oprava měšce (7. 12. 2026 – díl zastávky je jen mez, mýto z celého měšce): výpis proti témuž
    // HEAD bez opravy beze změny – u mýta T má každá karavana v ruce víc mincí než mýto, mýto tedy
    // na mince u kupců nesáhne (mince na konci T 517, S 97, svět 614).
    // Maso, sýr a luštěniny kupcům (Martin 7. 12. 2026 – Otázka 1: ves je prodá, kolik jich nahradí
    // obilí nad pojistkou; návrh Clauda – `hostTripFoodOffer`, `tripFoodOwed`): proti témuž HEAD bez
    // změny kupci berou uzené místo části obilí – obilí prodané kupcům T 1 881 → 1 767 kg (523)
    // a 1 408 → 1 141 kg (524), S 1 998 → 1 913 a 2 118 → 1 837 kg, rok 525 beze změny; mince na konci
    // T 517 → 535, S 97 → 112, svět 614 → 647 (maso je za výchozí ceny za tutéž energii 5 × dražší než
    // obilí); zásoby obilí T 29 187 → 29 201 kg, S 28 211 → 28 249 kg; příjezdy kupců a mýta beze změny.
    // Sníh (travel.md – Sníh, Martin 7. 12. 2026): karavany jdou v zimě mapou ≈ 6,9 dne místo ≈ 5,2,
    // přijíždějí tedy jindy a seed počasí T je 192 místo 245 (výš `FLOOD_SEED` – počasí vsi T se mění
    // s ním): za povodně 9.–11. 7. 523 čeká u brodu T jedna karavana 2 dny, bez mostu i jedna
    // 20. 7. 524 den, s mostem ten den projede. Příjezdy kupců T 29 → 31, S 37 → 38 (bez mýta T 41,
    // S 41); mýta 16 + 12 + 1 → 17 + 14 zaplacených, 0 + 6 + 1 → 1 + 6 otočení (523 + 524 + 525 –
    // v roce 525 do konce běhu v únoru už k hlídce T nikdo nepřijede); obilí prodané kupcům T
    // 1 767 → 1 768 kg (523) a 1 141 → 1 237 kg (524), S 1 913 → 2 040 a 1 837 → 2 088 kg; mince na
    // konci T 535 → 580, S 112 → 116, svět 647 → 696; zásoby obilí T 29 201 → 27 667 kg, S 28 249 →
    // 28 111 kg.
    // Odvodnění kotlinou k průlomům v horách (plán hranice po horách – Úloha 6, 9. 12. 2026): T na
    // novém místě (−51, 6) s tokem 29,7 karavany ročně místo 19,1 a seedem počasí 151 – výpis se
    // s dřívějším srovnat nedá. Příjezdy kupců T 53, S 53 (bez mýta T 56, S 56); mýta 25 + 23 + 5
    // zaplacených, 1 + 1 + 0 otočení (523 + 524 + 525); za povodně 13.–15. 7. 523 čekají u brodu T
    // dvě karavany 2 a 3 dny, bez mostu i jedna 5. 7. 524 den, s mostem 4. 7. 524 projede; mince
    // na konci T 952, S 153, svět 1 105.
    // Hranice podle masky hor (plán hranice po horách – Úloha 4, 9. 12. 2026): brány jinde, tok T
    // 32,2 karavany ročně a seed počasí 270 místo 151 (výš `FLOOD_SEED`) – povodně 8.–10. 8. 523
    // (u brodu T čeká jedna karavana 3 dny) a 19.–21. 6. 524 (s mostem 19. 6. projede, bez mostu
    // čeká 3 dny). Příjezdy kupců T 53, S 55 (bez mýta T 66, S 67); mýta 25 + 22 + 6 zaplacených,
    // 9 + 2 + 1 otočení (523 + 524 + 525); mez mýta z cesty dál s mýtem (`turnLimit`) – caravan:521:14
    // 19. den 6,2 (cesta dál bez mýta vede přes T dvakrát, dřívější výpočet dal 19,3); mince na konci
    // T 950, S 146, svět 1 096.
    console.log(
      'caravans-years',
      JSON.stringify({
        flowT: +flowT.toFixed(1),
        merchants: Object.fromEntries(merchants),
        withoutToll: {
          t: arrivalsOf(free, 't'),
          s: arrivalsOf(free, 's'),
          v: arrivalsOf(free, 'v'),
        },
        toll: [...tollByYear.entries()],
        limits,
        delayed,
        delayedNoBridge,
        overBridge: overBridge.map((d) => d - start),
        flood: { first: flood1.map((d) => d - start), second: flood2.map((d) => d - start) },
        grainSoldKg: Object.fromEntries([...grainSold].map(([k, kg]) => [k, Math.round(kg)])),
        purse: { handed: Object.fromEntries(handedTo), returned: Object.fromEntries(returnedBy) },
        coinsEnd: {
          t: t.state.coins ?? 0,
          s: s.state.coins ?? 0,
          v: v.state.coins ?? 0,
          world: coins,
        },
        people: { t: t.state.people.length, s: s.state.people.length, v: v.state.people.length },
        deaths,
        storesKg: {
          t: Math.round(t.state.storesKg),
          s: Math.round(s.state.storesKg),
          v: Math.round(v.state.storesKg),
        },
      }),
    );
  }, 1_800_000);
});
