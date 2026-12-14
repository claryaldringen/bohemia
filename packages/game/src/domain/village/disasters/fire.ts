// Požár (disasters.md – Požár; Martin 27. 10. 2026): stavba chytí podle hazardu, oheň přeskakuje
// řetězově na sousedy, stavba shoří i se zásobami domu; lidé neumírají, bydlí u příbuzných.

import { dateOfDayIndex } from '../../calendar';
import { applyBuildingTaken } from '../core/building-taken';
import { takeVillageMeatKg } from '../core/meat-stocks';
import type { Landscape } from '../../landscape';
import { createRandom, deriveSeed } from '../../landscape/random';
import { OBSTACLE_LOOKS, lookSpecies, type ObstacleLayer } from '../../landscape/obstacles/types';
import { obstaclesNear } from '../../landscape/obstacles/query';
import { workshopFootprints } from '../crafts/crafts';
import { dwellingShape } from '../buildings/dwelling-shape';
import { ownDwellings } from '../core/map-owner';
import { inDisasterProtection } from './disaster-schedule';
import { fireFighters, planFireFight } from './firefighting';
import { evacuationTarget } from '../people/population';
import { dwellingFootprint } from '../placement/placement-geometry';
import { occupants } from '../people/people';
import { convexDistance, pointInPolygon, type Point } from '../placement/polygon';
import { FIRE } from '../rules/rules-disasters';
import { returnChurchStone } from '../buildings/church-build';
import { recordRuins } from '../buildings/ruins';
import { abandonCamp } from '../crafts/burner-camp';
import { looseGrainKg } from '../fields/grain-pits';
import { HOUSE_FOODS, houseShares, type HouseFood, type HouseStock } from '../core/house-stores';
import { obstacleChangesAt, obstacleStatus, type ObstacleStatus } from '../core/obstacles';
import { villageLandSquares } from '../placement/squares';
import type { BuildingGoods } from '../types/types-capture';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { Dwelling, VillageState } from '../types';
import { weatherOf } from './weather';
import { addLogs } from '../forest/wood';

const DAYS_PER_YEAR = 365.25;

/** Hustota hořlavých stavebních dnů ve vsi: šance obydlí na rok s násobky dne (disasters.md – Požár). */
export function dwellingFireChance(
  d: Pick<Dwelling, 'type' | 'workshop'>,
  month: number,
  summer: ReturnType<typeof weatherOf>['summer'],
): number {
  let chance = FIRE.perBuildingPerYear;
  if (month >= FIRE.summerMonths.from && month <= FIRE.summerMonths.to) {
    if (summer === 'drought') chance *= FIRE.droughtFactor;
    else if (summer === 'dry') chance *= FIRE.dryFactor;
    else if (summer === 'wet' || summer === 'wetHarvest') chance *= FIRE.wetFactor;
  }
  if (FIRE.winterMonths.includes(month)) chance *= FIRE.winterFactor;
  const craft = d.workshop?.craft;
  if (craft === 'smith' || craft === 'burner' || craft === 'potter') chance *= FIRE.craftFactor;
  else if (d.type === 'zemnice') chance *= FIRE.zemniceFactor;
  return chance;
}

/** Půdorysy stavby (dílna jich má víc). */
function footprints(d: Dwelling): Point[][] {
  const shape = dwellingShape(d);
  return d.workshop
    ? workshopFootprints(d.workshop.craft, d.position, shape, d.type)
    : [dwellingFootprint(d.type, d.position, shape)];
}

/** Vzdálenost obrysů dvou staveb (m); 0 = dotýkají se. */
function buildingDistance(a: readonly Point[][], b: readonly Point[][]): number {
  let best = Infinity;
  for (const pa of a) for (const pb of b) best = Math.min(best, convexDistance(pa, pb));
  return best;
}

/** Šance přeskoku na vzdálenost `distanceM` (m) – nejbližší pásmo, jinak 0. */
export function jumpChance(distanceM: number): number {
  for (const jump of FIRE.jumps) if (distanceM <= jump.reachM) return jump.chance;
  return 0;
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  const t =
    len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  const ex = p[0] - (a[0] + t * dx);
  const ez = p[1] - (a[1] + t * dz);
  return Math.sqrt(ex * ex + ez * ez);
}

/** Co stojí mezi stavbami: listnaté stromy, keře a sady (disasters.md – Požár, zeleň). */
interface Greenery {
  layer: ObstacleLayer | null;
  status: ObstacleStatus | null;
  orchards: Point[][];
}

function greeneryOf(
  state: VillageState,
  day: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
): Greenery {
  return {
    layer: obstacles,
    status: obstacles ? obstacleStatus(obstacleChangesAt(state, day)) : null,
    orchards: landscape
      ? villageLandSquares(landscape, state, ['orchard']).map((s) => s.corners)
      : [],
  };
}

/** Je na spojnici středů staveb listnatý strom, keř nebo sad? */
function greeneryBetween(g: Greenery, a: Dwelling, b: Dwelling): boolean {
  const from: Point = [a.position.x, a.position.z];
  const to: Point = [b.position.x, b.position.z];
  const reach = FIRE.greeneryReachM;
  if (g.layer && g.status) {
    const minX = Math.min(from[0], to[0]) - reach;
    const maxX = Math.max(from[0], to[0]) + reach;
    const minZ = Math.min(from[1], to[1]) - reach;
    const maxZ = Math.max(from[1], to[1]) + reach;
    for (const i of obstaclesNear(g.layer, minX, minZ, maxX, maxZ)) {
      const kind = g.status.kindOf(g.layer, i);
      if (kind !== 'tree' && kind !== 'shrub') continue;
      if (kind === 'tree') {
        const species = lookSpecies(OBSTACLE_LOOKS[g.layer.look[i]!]!);
        if (species === 'fir' || species === 'pine') continue;
      }
      if (segmentDistance([g.layer.x[i]!, g.layer.z[i]!], from, to) <= reach) return true;
    }
    for (const o of g.status.addedIn(minX, minZ, maxX, maxZ)) {
      if (o.kind !== 'tree' && o.kind !== 'shrub') continue;
      if (segmentDistance([o.x, o.z], from, to) <= reach) return true;
    }
  }
  if (g.orchards.length > 0) {
    const length = Math.sqrt((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2);
    const steps = Math.max(1, Math.ceil(length));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const point: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      if (g.orchards.some((corners) => pointInPolygon(point, corners))) return true;
    }
  }
  return false;
}

/**
 * Řetězové šíření ohně (disasters.md – Požár): každá nově hořící stavba zkusí své sousedy jednou
 * (do 6 m 70 %, do 12 m 40 %, zeleň na spojnici šanci půlí, hašení ji sníží o 0,7 × účinnost).
 * Vrátí id všech hořících staveb (začátek první). Los každé dvojice je vlastní
 * (`deriveSeed(seed, 'fire-spread:' + den + ':' + z + ':' + na)`), takže nezávisí na pořadí průchodu.
 */
export function spreadFire(
  dwellings: readonly Dwelling[],
  startId: number,
  seed: number,
  day: number,
  greenery: Greenery,
  efficiency = 0,
): number[] {
  const sorted = [...dwellings].sort((a, b) => a.id - b.id);
  const byId = new Map(sorted.map((d) => [d.id, d] as const));
  const prints = new Map(sorted.map((d) => [d.id, footprints(d)] as const));
  const burning = [startId];
  const burnt = new Set(burning);
  const spreadFactor = 1 - FIRE.firefighting.spreadCut * efficiency;
  for (let head = 0; head < burning.length; head++) {
    const from = byId.get(burning[head]!);
    if (!from) continue;
    for (const to of sorted) {
      if (burnt.has(to.id)) continue;
      const dx = to.position.x - from.position.x;
      const dz = to.position.z - from.position.z;
      if (dx * dx + dz * dz > 60 * 60) continue;
      let chance = jumpChance(buildingDistance(prints.get(from.id)!, prints.get(to.id)!));
      if (chance === 0) continue;
      if (greeneryBetween(greenery, from, to)) chance *= FIRE.greeneryFactor;
      chance *= spreadFactor;
      const roll = createRandom(deriveSeed(seed, `fire-spread:${day}:${from.id}:${to.id}`)).next();
      if (roll < chance) {
        burnt.add(to.id);
        burning.push(to.id);
      }
    }
  }
  return burning;
}

/**
 * Přeskok ohně z hořící stavby, která není obydlím, s obrysy `footprint` (hořící kostel – plán
 * 2026-12-10-church-attack, Rozhodnutí plánu 9): každé stojící obydlí zkusí jednou podle
 * vzdálenosti obrysů jako od hořícího domu (`jumpChance` – do 6 m 70 %, do 12 m 40 %); los dvojice
 * ze `seed`, dne a obydlí (`fire-spread:` + den + `:` + obydlí). Zeleň na spojnici ani hašení
 * přeskok ze zdroje nemění (vrstva překážek tu není; hašení chrání domy, až hoří – `fireDay`).
 * Vrátí id obydlí, která chytla (vzestupně); dál se oheň šíří jako požár dne. Stav nemění.
 */
export function spreadFrom(
  state: Pick<VillageState, 'dwellings'>,
  day: number,
  footprint: readonly Point[][],
  seed: number,
): number[] {
  const caught: number[] = [];
  for (const to of [...state.dwellings].sort((a, b) => a.id - b.id)) {
    const chance = jumpChance(buildingDistance(footprint, footprints(to)));
    if (chance === 0) continue;
    const roll = createRandom(deriveSeed(seed, `fire-spread:${day}:${to.id}`)).next();
    if (roll < chance) caught.push(to.id);
  }
  return caught;
}

/** Jede dnes vsi požár? Ochrana nové vsi platí, vynucený požár ji přebije. */
function forcedFire(state: VillageState, day: number): number | undefined {
  return state.disasters?.override?.fire?.[day];
}

/**
 * Stojící obydlí, která dnes zapálil nepřítel (`disasters.arson` – událost `building-fire`;
 * groups.md – 34) – jako vynucený požár přebijí los i ochranu nové vsi. Záznam staršího dne smaže.
 */
function arsonToday(state: VillageState, day: number): number[] {
  const arson = state.disasters?.arson;
  if (!arson) return [];
  if (arson.day < day) {
    delete state.disasters!.arson;
    return [];
  }
  if (arson.day > day) return [];
  return arson.dwellingIds.filter((id) => state.dwellings.some((d) => d.id === id));
}

/**
 * Zapálení obydlí `dwellingId` nepřítelem (událost `building-fire` na začátku dne `day`; groups.md –
 * Rozhodnutí Martina 34): požár téhož dne (`fireDay`) jde jako náhodný – přeskok, zásoby, lidé
 * neumírají. Došky muži zapálí hned. `left` – dům napřed vyplenili (groups.md – řádky 59 a 64; Martin
 * 9. 12. 2026: „Co nepoberou, nechají v domě.“): shoří s tím, co v něm zůstalo (kg, víno l), ne
 * s podílem podle obyvatel (odnesené ves ztratila plením – `house-plunder`); soused, na kterého
 * oheň přeskočí, shoří se svými. Idempotentní pro týž den a obydlí. `own` – zapálili vlastní lidé
 * na pokyn hráče (Zapálit – `burn.ts`; `arson.own`), kronika pak neříká „Nepřítel“.
 */
export function igniteDwelling(
  state: VillageState,
  day: number,
  dwellingId: number,
  left?: HouseStock,
  own = false,
): ChronicleEvent[] {
  const disasters = (state.disasters ??= {});
  const arson =
    disasters.arson?.day === day ? disasters.arson : (disasters.arson = { day, dwellingIds: [] });
  if (left && !arson.left?.some((x) => x.dwellingId === dwellingId)) {
    (arson.left ??= []).push({ dwellingId, food: { ...left } });
  }
  if (own && !arson.own?.includes(dwellingId)) (arson.own ??= []).push(dwellingId);
  if (arson.dwellingIds.includes(dwellingId)) return [];
  arson.dwellingIds.push(dwellingId);
  return [];
}

/** Vybavení obydlí zapálených dnes (`disasters.arson.equipment`) – ubude při požáru. */
function equipmentToday(
  state: VillageState,
  day: number,
): readonly { dwellingId: number; journeyId: string; goods: BuildingGoods }[] {
  const arson = state.disasters?.arson;
  return arson?.day === day ? (arson.equipment ?? []) : [];
}

/** Množství krát `share` (poškození 0–1). */
function scaled<K extends string>(
  have: Partial<Record<K, number>>,
  share: number,
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const key of Object.keys(have) as K[]) out[key] = (have[key] ?? 0) * share;
  return out;
}

/** Co dnes zůstalo ve vypleněných obydlích (`disasters.arson.left`) – shoří přesně to. */
function leftToday(state: VillageState, day: number): ReadonlyMap<number, HouseStock> {
  const arson = state.disasters?.arson;
  return new Map(arson?.day === day ? (arson.left ?? []).map((x) => [x.dwellingId, x.food]) : []);
}

/**
 * Den požáru (disasters.md – Požár): ze seedu vsi a dne se zkusí vznik (hazard dne = Σ šance
 * obydlí s násobky ÷ délka roku), pak řetězové šíření a dopad. Mutuje stav, vrátí zápis do kroniky.
 * Ves bez počasí kraje (testy, kalibrace) nehoří. Hasí všichni dospělí, kdo jsou dnes ve vsi, řetězem od nejbližší vody
 * (`planFireFight`; plán uloží do `state.disasters.fireFight` pro práci dne a scénu); `efficiency`
 * přebije vypočtenou účinnost (jen testy).
 */
export function fireDay(
  state: VillageState,
  day: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
  efficiency?: number,
): ChronicleEvent[] {
  // plán hašení starší než dnešek je pryč – stav nenese starý požár (idempotentně)
  const old = state.disasters?.fireFight;
  if (old && old.day < day) delete state.disasters!.fireFight;
  // na sdílené mapě hoří jen obydlí vsi, která ji drží (obydlí druhé vsi ne)
  const own = ownDwellings(state);
  const lit = arsonToday(state, day).filter((id) => own.some((d) => d.id === id));
  const forced = forcedFire(state, day) ?? lit[0];
  if (forced === undefined) {
    if (state.weatherSeed === undefined) return [];
    if (inDisasterProtection(state.foundedDay, day)) return [];
  }
  if (own.length === 0) return [];
  let startId: number;
  if (forced !== undefined) {
    if (!own.some((d) => d.id === forced)) return [];
    startId = forced;
  } else {
    const date = dateOfDayIndex(day);
    const summer = weatherOf(state, date.year).summer;
    const sorted = [...own].sort((a, b) => a.id - b.id);
    const chances = sorted.map((d) => dwellingFireChance(d, date.month, summer));
    const total = chances.reduce((sum, c) => sum + c, 0);
    const daily = total / DAYS_PER_YEAR;
    const u = createRandom(deriveSeed(state.seed, 'fire:' + day)).next();
    if (u >= daily) return [];
    const target = (u / daily) * total;
    let acc = 0;
    startId = sorted[sorted.length - 1]!.id;
    for (let i = 0; i < sorted.length; i++) {
      acc += chances[i]!;
      if (target < acc) {
        startId = sorted[i]!.id;
        break;
      }
    }
  }
  const site = own.find((d) => d.id === startId)!;
  const fight = planFireFight(
    landscape,
    startId,
    site.position.x,
    site.position.z,
    fireFighters(state, day).length,
    day,
  );
  (state.disasters ??= {}).fireFight = fight;
  const used = efficiency ?? fight.efficiency;
  // plán nese použitou účinnost (testy ji mohou přebít)
  fight.efficiency = used;
  const greenery = greeneryOf(state, day, obstacles, landscape);
  const burning = spreadFire(own, startId, state.seed, day, greenery, used);
  // další obydlí zapálená nepřítelem týž den – oheň se šíří i od nich (los dvojice je nezávislý)
  for (const id of lit) {
    if (burning.includes(id)) continue;
    const from = spreadFire(own, id, state.seed, day, greenery, used);
    for (const b of from) if (!burning.includes(b)) burning.push(b);
  }
  // zapálili vlastní lidé (Zapálit), nebo nepřítel – kronika podle toho, kdo zapálil
  const ownLit = new Set(
    state.disasters?.arson?.day === day ? (state.disasters.arson.own ?? []) : [],
  );
  const enemy = lit.some((id) => !ownLit.has(id));
  const ownOnly = lit.length > 0 && !enemy;
  return [burnDown(state, day, startId, burning, used, enemy, leftToday(state, day), ownOnly)];
}

/**
 * Dopad požáru: hořící stavby se zřítí (zbytek jámy, jako po rozpadu) a obyvatelé se nastěhují
 * k příbuzným; zásoby domu (zrno mimo jámy, luštěniny, maso, sýr a víno) ubudou o podíl hořících
 * domů podle obyvatel (`houseShares` – groups.md, řádek 61; dřív ÷ počet obydlí), vypleněný dům
 * (`left`) s tím, co v něm zůstalo (nejvýš co ves má); seno ubude o podíl shořelých staveb (stohy
 * stojí u nich – návrh Clauda)
 * a shořelá dílna odnese svou zásobu uhlí, hřiven a keramiky. Zrno v jamách přečká.
 * Při hašení (`efficiency` > 0) stavba klesne o `1 − 0,5 × účinnost` a zřítí se jen na nule.
 * Poslední stojící obydlí vsi se nezboří úplně (lidé by neměli kam) – zůstane poničené.
 */
function burnDown(
  state: VillageState,
  day: number,
  startId: number,
  burningIds: readonly number[],
  efficiency: number,
  arson = false,
  left: ReadonlyMap<number, HouseStock> = new Map(),
  own = false,
): ChronicleEvent {
  const damage = 1 - FIRE.firefighting.damageShare * efficiency;
  const total = ownDwellings(state).length;
  const burnt = state.dwellings.filter((d) => burningIds.includes(d.id));
  // podíl hořících domů na zásobách – před zřícením (obyvatelé ještě bydlí doma)
  const hit = Math.min(1, damage);
  const withStores = burnt.filter((d) => !left.has(d.id));
  const lost = houseLoss(
    withStores.length > 0 ? houseShares(state, day) : new Map(),
    withStores,
    hit,
  );
  // vypleněné domy – shoří přesně, co v nich zůstalo
  const rest = leftLoss(burnt, left, hit);
  const destroyed: Dwelling[] = [];
  for (const d of burnt) {
    d.condition = Math.max(0, d.condition - damage);
    if (d.condition <= 1e-9) destroyed.push(d);
  }
  const burn = (have: number, food: HouseFood): number => {
    const stock = Math.max(0, have);
    return Math.min(stock, stock * lost[food] + rest[food]);
  };
  const lostGrain = burn(looseGrainKg(state), 'grainKg');
  state.storesKg -= lostGrain;
  const lostLegumes = burn(state.legumesKg ?? 0, 'legumesKg');
  if (state.legumesKg !== undefined) state.legumesKg -= lostLegumes;
  const lostMeat = burn(state.meatKg ?? 0, 'meatKg');
  // i zásoba z porážky 1. 11. shoří stejným podílem (součet uzeného zůstává přesný)
  takeVillageMeatKg(state, lostMeat);
  const lostCheese = burn(state.cheeseKg ?? 0, 'cheeseKg');
  if (state.cheeseKg !== undefined) state.cheeseKg -= lostCheese;
  const lostWine = burn(state.wineL ?? 0, 'wineL');
  if (state.wineL !== undefined) state.wineL -= lostWine;
  // stohy stojí u staveb – seno ubude o podíl shořelých staveb jako dřív
  const lostHay = (state.hay?.kg ?? 0) * (burnt.length / total) * hit;
  if (state.hay) state.hay.kg -= lostHay;
  // vybavení zapálené budovy (Útok s Ctrl, šípy) ubude jednou, podle poškození – zásoby její dílny
  // pak `burnWorkshopStocks` znovu nebere
  const equipped = new Set<number>();
  for (const e of equipmentToday(state, day)) {
    if (!burnt.some((d) => d.id === e.dwellingId)) continue;
    equipped.add(e.dwellingId);
    applyBuildingTaken(state, day, {
      journeyId: e.journeyId,
      building: { kind: 'dwelling', dwellingId: e.dwellingId },
      goods: scaled(e.goods.goods, hit),
      ...(e.goods.raw ? { raw: scaled(e.goods.raw, hit) } : {}),
    });
  }
  const lostCrafts = burnWorkshopStocks(
    state,
    burnt.filter((d) => !equipped.has(d.id)),
    damage,
  );
  collapseDwellings(state, day, destroyed);
  return {
    day,
    kind: 'fire',
    startedDwellingId: startId,
    ...(arson ? { arson: true as const } : {}),
    ...(own ? { own: true as const } : {}),
    burnedDwellingIds: [...burningIds],
    collapsedDwellingIds: destroyed.map((d) => d.id),
    lostGrainKg: Math.round(lostGrain),
    lostMeatKg: Math.round(lostMeat),
    lostCheeseKg: Math.round(lostCheese),
    lostHayKg: Math.round(lostHay),
    ...(lostLegumes > 0 ? { lostLegumesKg: Math.round(lostLegumes) } : {}),
    ...(lostWine > 0 ? { lostWineL: Math.round(lostWine) } : {}),
    ...lostCrafts,
  };
}

/**
 * Podíl zásob vsi, který shoří (každá potravina zvlášť): součet podílů hořících domů
 * (`houseShares`) × poškození `hit` (hašení – 0–1), nejvýš 1.
 */
function houseLoss(
  shares: ReadonlyMap<number, HouseStock>,
  burning: readonly Dwelling[],
  hit: number,
): HouseStock {
  const lost: HouseStock = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
  for (const food of HOUSE_FOODS) {
    let share = 0;
    for (const d of burning) share += shares.get(d.id)?.[food] ?? 0;
    lost[food] = Math.min(1, share) * hit;
  }
  return lost;
}

/**
 * Co shoří ve vypleněných domech (kg, víno l): součet toho, co v hořících domech s `left` zůstalo,
 * × poškození `hit` (hašení – 0–1).
 */
function leftLoss(
  burning: readonly Dwelling[],
  left: ReadonlyMap<number, HouseStock>,
  hit: number,
): HouseStock {
  const lost: HouseStock = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
  for (const d of burning) {
    const food = left.get(d.id);
    if (!food) continue;
    for (const f of HOUSE_FOODS) lost[f] += Math.max(0, food[f]) * hit;
  }
  return lost;
}

/**
 * Zřícení staveb po pohromě (požár, povodeň – disasters.md): poslední stojící obydlí vsi se
 * nezboří úplně (lidé by neměli kam) – zůstane poničené (stav 0,1); obyvatelé zřícených se
 * nastěhují k příbuzným (`evacuationTarget`), stavba vázaná na zřícený dům (přestavba, oprava…)
 * padá – klády se vrátí na hromadu; nový dům staví hráč běžnou stavbou (Martin 27. 10. 2026).
 * Na místě zůstane zbytek jámy jako po rozpadu. Mutuje stav i `destroyed` (bez ušetřeného).
 */
export function collapseDwellings(state: VillageState, day: number, destroyed: Dwelling[]): void {
  // kamenný dvorec nezmizí, shoří mu jen střecha (manor.md – Druhy dvorce, Požár; návrh Clauda
  // 13. 12. 2026, jako kostel): zdi stojí, nikdo v něm nebydlí, sídlem je dům vojvody. Už vyhořelý
  // znovu nehoří.
  const roofed = destroyed.filter((d) => d.stone === true);
  for (const d of roofed) destroyed.splice(destroyed.indexOf(d), 1);
  const fresh = roofed.filter((d) => d.roofBurnedDay === undefined);
  if (destroyed.length === 0 && fresh.length === 0) return;
  // poslední stojící obydlí se nezboří úplně (a vyhořelému dvorci nezhoří střecha) – lidé by
  // neměli kam
  const habitable = ownDwellings(state).filter((d) => d.roofBurnedDay === undefined);
  if (destroyed.length + fresh.length === habitable.length) {
    const all = [...destroyed, ...fresh];
    const spared = all.reduce((best, d) =>
      occupants(state, d.id).length > occupants(state, best.id).length ? d : best,
    );
    spared.condition = 0.1;
    if (destroyed.includes(spared)) destroyed.splice(destroyed.indexOf(spared), 1);
    else fresh.splice(fresh.indexOf(spared), 1);
    if (destroyed.length === 0 && fresh.length === 0) return;
  }
  const gone = new Set(destroyed.map((d) => d.id));
  const lost = new Set([...gone, ...fresh.map((d) => d.id)]);
  const homes = ownDwellings(state).filter((d) => !lost.has(d.id) && d.roofBurnedDay === undefined);
  for (const d of [...destroyed, ...fresh]) {
    const members = occupants(state, d.id);
    if (members.length === 0) continue;
    const target = evacuationTarget(state, day, members, d.id, homes);
    if (target) for (const p of members) p.dwellingId = target.id;
  }
  for (const d of fresh) {
    d.roofBurnedDay = day;
    d.disusedDay = day;
    d.condition = 1;
  }
  state.constructions = state.constructions.filter((c) => {
    const burnt = c.dwellingId !== null && gone.has(c.dwellingId);
    if (burnt && c.wood) addLogs(state, c.wood.fromPile, c.position);
    // přestavba dvorce na kámen shořela s dvorcem – nezazděný kámen se vrátí na hromadu
    if (burnt && c.stoneManor) returnChurchStone(state, c);
    return !burnt;
  });
  recordRuins(state, destroyed, day, true);
  // zemnice uhlíře u milíře v lese neshoří – zůstane opuštěná (workshops.md – Uhlíř – zemnice
  // u milíře)
  for (const d of destroyed) abandonCamp(state, d, day);
  state.dwellings = state.dwellings.filter((d) => !gone.has(d.id));
}

/**
 * Zásoby dílen jsou celoveské (`state.crafts`) – shořelá dílna odnese svůj podíl: kovárna uhlí,
 * hřivny a houbu, hrnčířství keramiku (podíl = 1 ÷ počet dílen téhož řemesla, krát poškození;
 * návrh Clauda). Milíř stojí venku, uhlíř tedy o zásobu nepřijde. Vrátí ztráty v kg do kroniky.
 */
function burnWorkshopStocks(
  state: VillageState,
  burnt: readonly Dwelling[],
  damage: number,
): Pick<
  Extract<ChronicleEvent, { kind: 'fire' }>,
  'lostCharcoalKg' | 'lostIronKg' | 'lostPotteryKg'
> {
  const stocks = state.crafts;
  const none = { lostCharcoalKg: 0, lostIronKg: 0, lostPotteryKg: 0 };
  if (!stocks) return none;
  const hit = Math.min(1, damage);
  const shopShare = (craft: 'smith' | 'potter'): number => {
    const all = state.dwellings.filter((d) => d.workshop?.craft === craft).length;
    const burning = burnt.filter((d) => d.workshop?.craft === craft).length;
    return all === 0 ? 0 : (burning / all) * hit;
  };
  const smith = shopShare('smith');
  const potter = shopShare('potter');
  const charcoal = stocks.charcoalKg * smith;
  const bars = (stocks.ironBarsKg ?? 0) * smith;
  const bloom = (stocks.bloomKg ?? 0) * smith;
  const pottery = stocks.potteryKg * potter;
  stocks.charcoalKg -= charcoal;
  if (stocks.ironBarsKg !== undefined) stocks.ironBarsKg -= bars;
  if (stocks.bloomKg !== undefined) stocks.bloomKg -= bloom;
  stocks.potteryKg -= pottery;
  return {
    lostCharcoalKg: Math.round(charcoal),
    lostIronKg: Math.round(bars + bloom),
    lostPotteryKg: Math.round(pottery),
  };
}
