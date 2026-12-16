import { FOOD_GOODS } from '../village/core/building-stores';
import { HOUSE_FOODS, houseStock, type HouseStock } from '../village/core/house-stores';
import type { TradeGoods } from '../village/types';
import { goneFromBuilding, noteTaken } from './building-access';
import { CARTS } from '../village/rules';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import { journeyCarts } from './journey-carts';
import { isCaptive } from './journey-homes';
import { roomOf } from './journey-raid';
import { sameCell } from '../village/people/world-grid';
import type {
  BuildingTarget,
  JourneyGroup,
  JourneyMember,
  JourneyState,
  LootFood,
} from './journey-types';
import { marchReachable } from './march';
import type { MarchGrid, Pos } from './march-grid';
import { dist2 } from './orders';
import { WAR } from './rules-war';

// Vyplenění domu (groups.md – řádky 61–64; plán 2026-12-09-house-plunder – Úloha 5). Martin
// 9. 12. 2026: „Podle mě se tím vynášením z domu moc zabýváš a zbytečně za tím hledáš nějakou
// složitou logiku“ a „Ať nedělají hromadu před domem, ale pokud mají vozy s místem, ať to nosí
// rovnou na vozy a 25kg ať si každý nechá u sebe. Co nepoberou, nechají v domě.“ Když po vyhraném
// nájezdu (cíl dům s `raided`) dojde k domu muž skupiny (`approachBuilding`), v tom taktu lidé
// hloučků u domu naloží ze zásob domu (`houseStock` – bez osiva a bez zrna odneseného při útěku,
// `JourneyState.keptGrain`), kolik unesou – každý do `WAR.carryKg.man` u sebe, zbytek vozy s volným
// místem (nosnost kořisti jako u nájezdu – `roomOf`, `CARTS.loadKg`); ves o odnesené přijde
// (`house-plunder` na následující den) a dům se hned zapálí – shoří s tím, co v něm zůstalo
// (`building-fire.left`). Žádná hromada ani doba práce; chození dovnitř a ven je jen animace scény.
// Jen det-math.

const EPS = 1e-9;

const empty = (): HouseStock => ({ grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 });

/** Součet zásob (kg, víno l počítané jako kg). */
function totalOf(food: HouseStock): number {
  return HOUSE_FOODS.reduce((sum, f) => sum + Math.max(0, food[f]), 0);
}

/**
 * Dojdou muži z místa `from` k domu `house` po mřížce mapy (`marchReachable` – brody, mosty, brány;
 * cíl ve stavbě se posune vedle ní)? Nedojdou – dům zapalují zápalné šípy (`journey-arrows.ts`).
 */
export function houseReachable(grid: MarchGrid, from: Pos, house: Pos): boolean {
  return marchReachable(grid, from, house);
}

/** Kdo z hloučků `groups` plení a nese: živí, nezranění, ne zajatci (v pořadí `members`). */
export function plunderersIn(s: JourneyState, groups: readonly number[]): JourneyMember[] {
  const set = new Set(groups);
  return s.members.filter(
    (m) => m.status === 'active' && !m.wounded && !isCaptive(m) && set.has(m.group),
  );
}

/**
 * Zásoby domu cíle `t` v den výpravy (`houseStock`) bez zrna, které lidé odnesli při útěku
 * (`JourneyState.keptGrain`); `withoutSeed` – bez osiva (co plenění bere). S osivem je to, s čím dům
 * shoří, když ho nikdo nevyplenil (zápalné šípy – `building-fire.left`).
 */
export function houseFood(
  s: JourneyState,
  t: BuildingTarget,
  ctx: TickContext,
  withoutSeed = false,
): HouseStock {
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const kept = s.keptGrain?.[t.villageId];
  return houseStock(village, s.day, t.dwellingId, {
    ...(kept !== undefined ? { keptGrainKg: kept } : {}),
    ...(withoutSeed ? { withoutSeed: true as const } : {}),
  });
}

/** Co z domu výprava odnesla a co v něm zůstalo (kg, víno l). */
export interface Plundered {
  taken: HouseStock;
  left: HouseStock;
}

/**
 * Vyplenění domu cíle `t` v den výpravy: lidé a vozy hloučků `groups` u domu naloží ze zásob domu
 * (`houseStock` bez osiva a bez zrna odneseného při útěku, bez toho, co výprava z domu týž den už
 * vzala a ves to ještě nezapsala – `goneFromBuilding`, jako `burnLeft`), kolik unesou (`loadFood`);
 * ves dostane `house-plunder` s odneseným na následující den (nic neodnesli – žádná událost) a
 * odnesené se zapíše do `taken` (další Odvézt ani zapálení ho znovu nepočítá). Zůstane, co
 * nepobrali, a osivo (to dům má, plenění ho nebere – war.md, Kořist) – shoří s domem. Mutuje stav.
 */
export function plunderHouse(
  s: JourneyState,
  t: BuildingTarget,
  groups: readonly number[],
  ctx: TickContext,
  out: TickOut,
): Plundered {
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const gone = goneFromBuilding(s, t.villageId, village, {
    kind: 'dwelling',
    dwellingId: t.dwellingId,
  });
  const less = (food: HouseStock): HouseStock => {
    for (const f of HOUSE_FOODS) food[f] = Math.max(0, food[f] - (gone[FOOD_GOODS[f]] ?? 0));
    return food;
  };
  const inHouse = less({ ...houseFood(s, t, ctx) });
  const loot = less({ ...houseFood(s, t, ctx, true) });
  const taken = loadFood(s, loot, groups);
  const left = empty();
  for (const f of HOUSE_FOODS) left[f] = Math.max(0, inHouse[f] - taken[f]);
  if (totalOf(taken) > EPS) {
    const goods: TradeGoods = {};
    for (const f of HOUSE_FOODS) if (taken[f] > 0) goods[FOOD_GOODS[f]] = taken[f];
    noteTaken(s, t.villageId, Math.max(s.day, village.lastDay) + 1, { goods });
    out.events.push({
      villageId: t.villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'house-plunder',
        journeyId: s.id,
        dwellingId: t.dwellingId,
        food: taken,
        ...(s.leaderName ? { leader: s.leaderName } : {}),
      },
    });
  }
  return { taken, left };
}

/** Druhy kořisti, které lidé a vozy nesou (kg, víno l) – pořadí skladby `lootFood`. */
const LOOT_GOODS = ['grainKg', 'legumesKg', 'meatKg', 'cheeseKg', 'wineL', 'waxKg'] as const;
type LootGood = (typeof LOOT_GOODS)[number];

/**
 * Lidé (`plunderersIn`) a vozy hloučků `groups` naloží z `food`, kolik unesou – jako kořist nájezdu
 * (`takeSpoils`): lidé v pořadí `members` do `roomOf` (`WAR.carryKg.man` bez jídla a kořisti, kterou
 * nesou), zbytek vozy do `CARTS.loadKg` bez jídla a kořisti na nich. Bere se ze všech potravin
 * poměrně, skladba do `lootFood`. Vrátí naložené (kg, víno l). Mutuje stav (ne `food`).
 */
export function loadFood(s: JourneyState, food: HouseStock, groups: readonly number[]): HouseStock {
  return loadGoods(s, food, groups);
}

/**
 * Jako `loadFood` pro libovolné druhy kořisti `goods` (zásoby domu; svíčky a víno kostela –
 * `ChurchStock`, plán 2026-12-10-church-attack – Rozhodnutí plánu 2): bere se ze všech druhů
 * poměrně, vosk váží v nosnosti jako jídlo (Rozhodnutí plánu 10). Vrátí naložené po týchž druzích.
 */
export function loadGoods<T extends Partial<Record<LootGood, number>>>(
  s: JourneyState,
  goods: T,
  groups: readonly number[],
): T {
  const kinds = LOOT_GOODS.filter((k) => goods[k] !== undefined);
  const all = kinds.reduce((sum, k) => sum + Math.max(0, goods[k]!), 0);
  const loaded: Partial<Record<LootGood, number>> = {};
  for (const k of kinds) loaded[k] = 0;
  if (all <= EPS) return loaded as T;
  const set = new Set(groups);
  let taken = 0;
  for (const m of plunderersIn(s, groups)) {
    const take = Math.min(roomOf(m), all - taken);
    if (take <= EPS) continue;
    m.lootKg = (m.lootKg ?? 0) + take;
    taken += take;
  }
  for (const c of journeyCarts(s)) {
    if (all - taken <= EPS || !set.has(c.group)) continue;
    const room = Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0));
    const take = Math.min(room, all - taken);
    if (take <= EPS) continue;
    c.lootKg = (c.lootKg ?? 0) + take;
    taken += take;
  }
  if (taken <= EPS) return loaded as T;
  const part = taken >= all - EPS ? 1 : taken / all;
  const mix: LootFood = s.lootFood ?? { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0 };
  for (const k of kinds) {
    const kg = Math.max(0, goods[k]!) * part;
    loaded[k] = kg;
    if (kg > 0 || mix[k] !== undefined) mix[k] = (mix[k] ?? 0) + kg;
  }
  s.lootFood = mix;
  return loaded as T;
}

/**
 * Dům, který lidé hloučku `g` dnes vyplenili a zapálili (pohled pro scénu – plán
 * 2026-12-09-house-plunder, Úloha 9): záznam `burns` z dneška bez šípů se dveřmi (`at.door`),
 * hlouček stojí u domu (do `WAR.burn.reachM` od středu) a má kdo nese (`plunderersIn`). Hra cesty
 * dovnitř a ven nepočítá – scéna do vzplanutí domu (ves dostane `building-fire` druhý den) ukazuje, jak
 * muži chodí ke dveřím a zpět. Jinak null.
 */
export function plunderingAt(s: JourneyState, g: JourneyGroup): { door: Pos; house: Pos } | null {
  const reach2 = WAR.burn.reachM * WAR.burn.reachM;
  for (const b of s.burns ?? []) {
    const at = b.at;
    if (b.litDay !== s.day || b.arrows || !at?.door || !sameCell(at.cell, g.cell)) continue;
    if (dist2(g.pos, at.house) > reach2 || plunderersIn(s, [g.id]).length === 0) continue;
    return { door: { ...at.door }, house: { ...at.house } };
  }
  return null;
}
