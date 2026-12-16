import { buildingStock, enterableBuildings, FOOD_GOODS } from '../village/core/building-stores';
import { isVillageAsleep } from '../village/people/departure';
import { isPieceGood, TRADE_GOODS } from '../village/trade/goods';
import { TRADE_GOOD_VALUES } from '../village/rules';
import type {
  BuildingGoods,
  CaptureRef,
  CraftRaw,
  TradeGood,
  TradeGoods,
  VillageState,
} from '../village/types';
import { sameTarget } from './journey-parties';
import { loadGoods, plunderersIn } from './journey-plunder';
import { roomOf } from './journey-raid';
import { LOOT_KEY, RAW_UNIT_KG, roomForPurchase } from './journey-trade-load';
import type { JourneyState, JourneyTaken, PartyPresence } from './journey-types';
import { MissingData, type TickOut } from './tick-context';
import type { CampaignWorld } from './war-types';

// Vybavení budov k dispozici (plán Dobývání budov – Úloha 2; building-capture.md – Vybavení budovy,
// Rozhodnutí plánu 1–5): které budovy cizí vsi má výprava za války k dispozici, co v nich je (bez
// toho, co už vzala a ves o tom ještě neví) a jak se to naloží. Čisté funkce nad stavem výpravy
// a vsi, žádné I/O; stav mění jen `takeFromBuildings`, `loadTaken` a `forgetTaken`.

/** Technická mez, ne pravidlo: šum plovoucí čárky. */
const EPS = 1e-9;

/** Suroviny dílen v pevném pořadí (nakládání, odečítání). */
export const RAW_KEYS = Object.keys(RAW_UNIT_KG) as (keyof CraftRaw)[];

/** Kusové suroviny (hroty a klády) se nakládají celé. */
export const PIECE_RAW: ReadonlySet<keyof CraftRaw> = new Set(['arrowheads', 'timber']);

/**
 * Rod vsi `villageId` je ve válce s rodem výpravy (`alarmOf` + `enemyHouses`, jako obchod skupiny –
 * `tradeAtVillage`); ves bez rodu válku nemá. Svět rod vsi ještě nenačetl – `MissingData`.
 */
export function atWarWith(villageId: string, world: CampaignWorld): boolean {
  if (!world.alarmOf) return false;
  const owner = world.alarmOf(villageId);
  if (owner === null) throw new MissingData([], [villageId]);
  return owner.houseId !== null && (world.enemyHouses?.has(owner.houseId) ?? false);
}

/** Hlouček z faktů `p` stojí uvnitř budovy `ref` vsi `villageId`? */
function insideOf(p: PartyPresence, villageId: string, ref: CaptureRef): boolean {
  if (ref.kind === 'church') {
    return p.church?.villageId === villageId && p.church.churchId === ref.churchId;
  }
  return p.house?.villageId === villageId && p.house.dwellingId === ref.dwellingId;
}

/** Skupina `p` je poražená u dveří budovy `ref` (`doors`, `churches[].beaten`)? */
function beatenAt(s: JourneyState, villageId: string, ref: CaptureRef, p: PartyPresence): boolean {
  const beaten =
    ref.kind === 'church'
      ? s.churches?.find((c) => c.villageId === villageId && c.churchId === ref.churchId)?.beaten
      : s.doors?.find((d) => d.villageId === villageId && d.dwellingId === ref.dwellingId)?.beaten;
  return (beaten ?? []).some((x) => sameTarget(x, p));
}

/**
 * `enterableBuildings` bez budov s hloučky jiného rodu (fakta `house` / `church`); poražení u dveří
 * se nepočítají. Válku ověřuje volající (`atWarWith`). Spící (vymřelá, opuštěná) ves nevydává nic:
 * nepřijímá schránku, takže by vzaté `building-taken` nikdy neubylo a po `forgetTaken` by zásoby
 * vznikly znovu (návrh Clauda – zásoby nevzniknou ani nezmizí).
 */
export function buildingsAtHand(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  facts: readonly PartyPresence[],
): CaptureRef[] {
  if (isVillageAsleep(village)) return [];
  return enterableBuildings(village).filter(
    (ref) =>
      !facts.some(
        (p) =>
          p.houseId !== s.houseId && insideOf(p, villageId, ref) && !beatenAt(s, villageId, ref, p),
      ),
  );
}

/** Odečte `taken` od zásoby `have` (po druzích, nejvýš co je); vrátí nevyčerpané `taken`. */
function subtractFrom<K extends string>(
  have: Partial<Record<K, number>>,
  taken: Partial<Record<K, number>>,
  keys: readonly K[],
): void {
  for (const key of keys) {
    const want = taken[key] ?? 0;
    const amount = have[key] ?? 0;
    if (!(want > EPS) || !(amount > 0)) continue;
    const part = Math.min(want, amount);
    have[key] = amount - part;
    taken[key] = want - part;
  }
}

/**
 * Vybavení budov `refs` (`buildingStock` s `withoutSeed` a `keptGrain`) minus to, co výprava vzala
 * a ves to ještě nezapsala (`taken` té vsi se dnem > `village.lastDay`), odečtené v pořadí `refs`.
 */
export function stockAtHand(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  refs: readonly CaptureRef[],
): { ref: CaptureRef; goods: BuildingGoods }[] {
  const kept = s.keptGrain?.[villageId];
  const goodsLeft: TradeGoods = {};
  const rawLeft: CraftRaw = {};
  for (const t of s.taken ?? []) {
    if (t.villageId !== villageId || t.day <= village.lastDay) continue;
    for (const good of TRADE_GOODS) {
      if ((t.goods[good] ?? 0) > 0) goodsLeft[good] = (goodsLeft[good] ?? 0) + t.goods[good]!;
    }
    for (const key of RAW_KEYS) {
      if ((t.raw?.[key] ?? 0) > 0) rawLeft[key] = (rawLeft[key] ?? 0) + t.raw![key]!;
    }
  }
  return refs.map((ref) => {
    const stock = buildingStock(village, s.day, ref, {
      withoutSeed: true,
      ...(kept !== undefined ? { keptGrainKg: kept } : {}),
    });
    const goods: TradeGoods = { ...stock.goods };
    subtractFrom(goods, goodsLeft, TRADE_GOODS);
    const raw: CraftRaw = { ...stock.raw };
    subtractFrom(raw, rawLeft, RAW_KEYS);
    for (const good of TRADE_GOODS) if (!((goods[good] ?? 0) > EPS)) delete goods[good];
    for (const key of RAW_KEYS) if (!((raw[key] ?? 0) > EPS)) delete raw[key];
    return { ref, goods: { goods, ...(Object.keys(raw).length > 0 ? { raw } : {}) } };
  });
}

/**
 * Co z budovy `ref` výprava už vzala a ves to ještě nezapsala: vybavení bez osiva (`buildingStock`)
 * minus `stockAtHand` (v pořadí `enterableBuildings`), po druzích zboží. Nic nevzala – prázdné.
 * Zapálení Útokem s Ctrl od toho odečte, co v budově ještě je (plán Dobývání budov – Úloha 3).
 */
export function goneFromBuilding(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  ref: CaptureRef,
): TradeGoods {
  const gone: TradeGoods = {};
  if (!(s.taken ?? []).some((t) => t.villageId === villageId && t.day > village.lastDay)) {
    return gone;
  }
  const kept = s.keptGrain?.[villageId];
  const full = buildingStock(village, s.day, ref, {
    withoutSeed: true,
    ...(kept !== undefined ? { keptGrainKg: kept } : {}),
  });
  const have = stockAtHand(s, villageId, village, enterableBuildings(village)).find((x) =>
    sameRef(x.ref, ref),
  );
  for (const good of TRADE_GOODS) {
    const diff = (full.goods[good] ?? 0) - (have?.goods.goods[good] ?? 0);
    if (diff > EPS) gone[good] = diff;
  }
  return gone;
}

/**
 * Vybavení budovy `ref` kromě jídla (výrobky a suroviny dílny, mince a zbroj dvorce), které shoří
 * s budovou při Útoku s Ctrl: `stockAtHand` bez jídla (`FOOD_GOODS`), tedy bez už vzatého. Nic –
 * undefined.
 */
export function equipmentAtHand(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  ref: CaptureRef,
): BuildingGoods | undefined {
  const have = stockAtHand(s, villageId, village, enterableBuildings(village)).find((x) =>
    sameRef(x.ref, ref),
  );
  if (!have) return undefined;
  const food: ReadonlySet<TradeGood> = new Set(Object.values(FOOD_GOODS));
  const goods: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = have.goods.goods[good] ?? 0;
    if (!food.has(good) && amount > EPS) goods[good] = amount;
  }
  const hasRaw = Object.keys(have.goods.raw ?? {}).length > 0;
  if (Object.keys(goods).length === 0 && !hasRaw) return undefined;
  return { goods, ...(hasRaw ? { raw: { ...have.goods.raw } } : {}) };
}

/** Táž budova? */
export function sameRef(a: CaptureRef, b: CaptureRef): boolean {
  return a.kind === 'church'
    ? b.kind === 'church' && a.churchId === b.churchId
    : b.kind === 'dwelling' && a.dwellingId === b.dwellingId;
}

/** Součet vybavení budov `list` (zboží a suroviny). */
export function sumGoods(list: readonly { goods: BuildingGoods }[]): BuildingGoods {
  const goods: TradeGoods = {};
  const raw: CraftRaw = {};
  for (const { goods: g } of list) {
    for (const good of TRADE_GOODS) {
      if ((g.goods[good] ?? 0) > 0) goods[good] = (goods[good] ?? 0) + g.goods[good]!;
    }
    for (const key of RAW_KEYS) {
      if ((g.raw?.[key] ?? 0) > 0) raw[key] = (raw[key] ?? 0) + g.raw![key]!;
    }
  }
  return { goods, ...(Object.keys(raw).length > 0 ? { raw } : {}) };
}

/**
 * Vybavení k nabídnutí hráči: kusové zboží (zlato, luky, klády…) a kusové suroviny (hroty, klády)
 * dolů na celé kusy – objednávka je smí jen celé (`cleanTake`), klient i server se tak shodnou.
 * Nulové druhy vypadnou.
 */
export function wholeGoods(have: BuildingGoods): BuildingGoods {
  const goods: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = have.goods[good] ?? 0;
    const whole = isPieceGood(good) ? Math.floor(amount + EPS) : amount;
    if (whole > 0) goods[good] = whole;
  }
  const raw: CraftRaw = {};
  for (const key of RAW_KEYS) {
    const amount = have.raw?.[key] ?? 0;
    const whole = PIECE_RAW.has(key) ? Math.floor(amount + EPS) : amount;
    if (whole > 0) raw[key] = whole;
  }
  return { goods, ...(Object.keys(raw).length > 0 ? { raw } : {}) };
}

/** Přičte vzaté do `s.taken` (jeden záznam na ves a den). */
export function noteTaken(
  s: JourneyState,
  villageId: string,
  day: number,
  got: BuildingGoods,
): void {
  const list = (s.taken ??= []);
  let entry: JourneyTaken | undefined = list.find(
    (t) => t.villageId === villageId && t.day === day,
  );
  if (!entry) {
    entry = { villageId, day, goods: {} };
    list.push(entry);
  }
  for (const good of TRADE_GOODS) {
    if ((got.goods[good] ?? 0) > 0) entry.goods[good] = (entry.goods[good] ?? 0) + got.goods[good]!;
  }
  for (const key of RAW_KEYS) {
    const amount = got.raw?.[key] ?? 0;
    if (!(amount > 0)) continue;
    entry.raw ??= {};
    entry.raw[key] = (entry.raw[key] ?? 0) + amount;
  }
}

/**
 * Ubere `want` z budov `stock` v jejich pořadí, nejvýš co v nich je; každé budově `building-taken`
 * na `max(s.day, lastDay) + 1` (ref `journey:<id>:<takt>:<n>`, `leader` z `s.leaderName`), zápis
 * do `taken`. `lastDay` – poslední spočtený den vsi: schránka posune zprávu pro už spočtený den na
 * `lastDay + 1`, a `stockAtHand` vzaté odečítá, dokud ho ves nezapíše (`taken.day > lastDay`) –
 * den zápisu proto musí být tentýž (jinak by ves dál před výpravou ukazovala vzaté jako nevzaté).
 * `eaten` – snědli to. Vrátí vzaté. Mutuje stav výpravy a `out`.
 */
export function takeFromBuildings(
  s: JourneyState,
  villageId: string,
  stock: readonly { ref: CaptureRef; goods: BuildingGoods }[],
  want: BuildingGoods,
  out: TickOut,
  eaten?: true,
  lastDay?: number,
): BuildingGoods {
  const goodsLeft: TradeGoods = { ...want.goods };
  const rawLeft: CraftRaw = { ...want.raw };
  const all: BuildingGoods = { goods: {} };
  const day = Math.max(s.day, lastDay ?? s.day) + 1;
  for (const { ref, goods: have } of stock) {
    const got: BuildingGoods = { goods: {} };
    const raw: CraftRaw = {};
    for (const good of TRADE_GOODS) {
      const part = Math.min(goodsLeft[good] ?? 0, have.goods[good] ?? 0);
      if (!(part > EPS)) continue;
      got.goods[good] = part;
      goodsLeft[good] = (goodsLeft[good] ?? 0) - part;
    }
    for (const key of RAW_KEYS) {
      const part = Math.min(rawLeft[key] ?? 0, have.raw?.[key] ?? 0);
      if (!(part > EPS)) continue;
      raw[key] = part;
      rawLeft[key] = (rawLeft[key] ?? 0) - part;
    }
    if (Object.keys(raw).length > 0) got.raw = raw;
    if (Object.keys(got.goods).length === 0 && got.raw === undefined) continue;
    out.events.push({
      villageId,
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'building-taken',
        journeyId: s.id,
        building: ref,
        goods: got.goods,
        ...(got.raw ? { raw: got.raw } : {}),
        ...(eaten ? { eaten } : {}),
        ...(s.leaderName !== undefined ? { leader: s.leaderName } : {}),
      },
    });
    noteTaken(s, villageId, day, got);
    const sum = sumGoods([{ goods: all }, { goods: got }]);
    all.goods = sum.goods;
    if (sum.raw) all.raw = sum.raw;
  }
  return all;
}

/** Hmotnost kusu zboží `good` pro nosiče (kg); 0 – nic neváží (mince, zlato). */
const unitKg = (good: TradeGood): number => TRADE_GOOD_VALUES[good].carryKg;

/**
 * Kolik z `want` kusů či kg zboží s hmotností `unit` se vejde do `room` kg: mince a zlato
 * (`unit` 0) vždy celé, kusové zboží celými kusy, ostatní do zbytku nosnosti.
 */
function fitting(piece: boolean, want: number, unit: number, room: number): number {
  if (unit <= 0) return want;
  const fits = Math.min(want, room / unit);
  return piece ? Math.floor(fits + EPS) : Math.max(0, fits);
}

/**
 * Naloží hloučkům `groupIds` nejvýš `wants` (Rozhodnutí plánu 4 a 5) po druzích v pořadí `order`,
 * pak suroviny; vrátí naložené. Obilí napřed do jídla lidí, pak jídlo, víno a vosk do kořisti
 * (`loadGoods`), ostatní zboží, mince, zlato a suroviny do nákladu stáda (smí ho nést jen hlouček
 * stáda – jinak se ten druh přeskočí). Mutuje stav.
 */
export function loadTaken(
  s: JourneyState,
  groupIds: readonly number[],
  wants: BuildingGoods,
  order: readonly TradeGood[],
): BuildingGoods {
  const got: BuildingGoods = { goods: {} };
  const first = groupIds[0];
  if (first === undefined) return got;
  const herdOk = s.herd === undefined || groupIds.includes(s.herd.group);
  const herd = (): NonNullable<JourneyState['herd']> =>
    (s.herd ??= {
      group: first,
      livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    });
  for (const good of order) {
    const key = LOOT_KEY[good];
    if (key === undefined && !herdOk) continue;
    const want = wants.goods[good] ?? 0;
    if (!(want > EPS)) continue;
    const amount = fitting(isPieceGood(good), want, unitKg(good), roomForPurchase(s, groupIds));
    if (!(amount > EPS)) continue;
    if (key === undefined) {
      const into = (herd().goods ??= {});
      into[good] = (into[good] ?? 0) + amount;
      got.goods[good] = amount;
      continue;
    }
    let left = amount;
    let loaded = 0;
    if (good === 'grain') {
      for (const m of plunderersIn(s, groupIds)) {
        const take = Math.min(roomOf(m), left);
        if (take <= EPS) continue;
        m.foodKg = (m.foodKg ?? 0) + take;
        left -= take;
        loaded += take;
      }
    }
    if (left > EPS) loaded += loadGoods(s, { [key]: left }, groupIds)[key] ?? 0;
    if (loaded > EPS) got.goods[good] = loaded;
  }
  if (!herdOk) return got;
  const raw: CraftRaw = {};
  for (const key of RAW_KEYS) {
    const want = wants.raw?.[key] ?? 0;
    if (!(want > EPS)) continue;
    const amount = fitting(
      PIECE_RAW.has(key),
      want,
      RAW_UNIT_KG[key],
      roomForPurchase(s, groupIds),
    );
    if (!(amount > EPS)) continue;
    const into = (herd().raw ??= {});
    into[key] = (into[key] ?? 0) + amount;
    raw[key] = amount;
  }
  if (Object.keys(raw).length > 0) got.raw = raw;
  return got;
}

/** Zapomene vzaté vybavení se dnem < `s.day` (ves ho už zapsala nebo zapíše dnes). */
export function forgetTaken(s: JourneyState): void {
  if (!s.taken) return;
  const rest = s.taken.filter((t) => t.day >= s.day);
  if (rest.length > 0) s.taken = rest;
  else delete s.taken;
}
