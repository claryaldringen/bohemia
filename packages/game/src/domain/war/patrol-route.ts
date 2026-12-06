import type { GridCell } from '../village/people/world-grid';
import type { TollPlace } from '../village/types';
import { FOOD_NEED_KG_PER_YEAR } from '../village/rules/rules-fields';
import { MARKET } from '../village/rules/rules-market';
import { cellsToward } from '../world/description/report';
import type { Pos } from './march-grid';
import { patrolPasses, patrolVerdict, type PatrolVerdict } from './patrol-encounter';
import { straightMapPath } from './patrol-path';
import { tollPlaceOf, type PatrolPoint } from './patrol-types';

// Hlídky na cestě výpravy bez chůze (trh, zásilka – docs/design/patrols.md, Rozhodnutí plánu 7;
// plán 2026-12-05-patrols – Úloha 10). Cesta po mapě je úsečka mezi body obvodu k předchozí
// a další mapě (`straightMapPath`), doma od branky dvorce, u cíle k jeho brance; cesta zpět táž
// pozpátku. Výprava rozhoduje při odeslání podle hlídek v tu chvíli (`routeTolls`): zastavení
// vlastní hlídkou – nejede; mýto zaplatí ves hned při odjezdu, je-li levnější než objížďka; mapu
// mimo domov a cíl jinak objede (den cesty za mapu navíc); na domovské či cílové mapě bez mincí
// nejede. Bez krajiny a I/O – hlídky z registru a branky dodá use-case.

/** Výprava nejede – na cestě ji zastaví hlídka vlastní vsi (bez průchodu vlastních lidí). */
export const PATROL_BLOCKED_REASON = 'Hlídka na cestě výpravu nepustí.';
/** Výprava nejede – na mýto hlídky na domovské či cílové mapě ves nemá mince. */
export const PATROL_TOLL_REASON = 'Na mýto na cestě ves nemá.';

/** Hlídka, kterou výprava na cestě potká, a její výrok. */
export interface RoutePatrol {
  /** Klíč bodu registru (`PatrolPoint.key`). */
  key: string;
  /** Domovská ves hlídky – dostane mýto. */
  villageId: string;
  /** Místo hlídky – mýto u cesty (`tollPlaceOf`; patrols.md – Rozhraní hlídky); chybí – neznámé. */
  at?: TollPlace;
  leg: 'there' | 'back';
  /** Mapa cesty (`routeMaps`): 0 = domov, `RoutePatrols.lastMap` = cíl. */
  mapIndex: number;
  verdict: PatrolVerdict;
}

/** Hlídky na cestě výpravy (`routePatrols`) a index cílové mapy. */
export interface RoutePatrols {
  lastMap: number;
  /** V pořadí cesty – tam od domova k cíli, zpět od cíle domů. */
  met: RoutePatrol[];
}

/** Mýto, které výprava zaplatí hlídce `key` vsi `villageId` (tam i zpět dohromady). */
export interface RouteTollPaid {
  villageId: string;
  key: string;
  coins: number;
  /** Místo hlídky (mýto u cesty); chybí – plán výpravy uložený před 6. 12. 2026. */
  at?: TollPlace;
}

/** Branky dvorců na koncích cesty; null – střed mapy (konec bez hlídky branku nepotřebuje). */
export interface RouteGates {
  from: Pos | null;
  to: Pos | null;
}

/** Co výprava na mýto má a co ji stojí objížďka (`routeTolls`). */
export interface RouteTollBudget {
  /** Mince, které ves na mýto má (bez mincí v nákladu výpravy). */
  coins: number;
  /** Cena dne cesty výpravy v mincích (`tripDayCoins`). */
  dayCoins: number;
  /** Dní cesty navíc za objetou mapu. */
  detourDays: number;
}

export type RouteTolls =
  | {
      ok: true;
      /** Mince, které ves při odjezdu zaplatí (Σ `tollPaid`). */
      tollCoins: number;
      tollPaid: RouteTollPaid[];
      /**
       * Objeté mapy – indexy `routeMaps` (0 = domov) v pořadí cesty, tam a zpět (plán
       * 2026-12-05-travel-tempo – Úloha 1). Pro `TravelLeg.detours` cesty zpět přepočítá volající
       * index na úsek `maps.length − 1 − i`.
       */
      detourMaps: { there: number[]; back: number[] };
    }
  | { ok: false; reason: string };

/** Střed mapy – konec cesty bez známé branky. */
const CENTRE: Pos = { x: 0, z: 0 };

/** Mapy cesty z `from` do `to` po zemi: výchozí mapa a pak `cellsToward` (0 = domov, poslední = cíl). */
export function routeMaps(from: GridCell, to: GridCell): GridCell[] {
  return [{ x: from.x, y: from.y }, ...cellsToward(from, to)];
}

/**
 * Hlídky z `points`, které výprava vsi `travellerVillageId` potká na cestě po mapách `maps`
 * (`routeMaps`) tam a zpět (`patrolPasses`), s výrokem (`patrolVerdict`). Na každé mapě úsečka
 * `straightMapPath`: doma od branky `gates.from`, u cíle k brance `gates.to`, jinak mezi body obvodu
 * k předchozí a další mapě; cesta zpět táž pozpátku. V pořadí cesty.
 */
export function routePatrols(
  points: readonly PatrolPoint[],
  maps: readonly GridCell[],
  gates: RouteGates,
  travellerVillageId: string,
): RoutePatrol[] {
  const last = maps.length - 1;
  const paths = maps.map((cell, i) =>
    straightMapPath(
      cell,
      i === 0 ? (gates.from ?? CENTRE) : maps[i - 1]!,
      i === last ? (gates.to ?? CENTRE) : maps[i + 1]!,
    ),
  );
  const out: RoutePatrol[] = [];
  const meet = (leg: RoutePatrol['leg'], i: number): void => {
    const path = leg === 'there' ? paths[i]! : [...paths[i]!].reverse();
    for (const pass of patrolPasses(points, maps[i]!, path)) {
      out.push({
        key: pass.point.key,
        villageId: pass.point.homeVillageId,
        at: tollPlaceOf(pass.point),
        leg,
        mapIndex: i,
        verdict: patrolVerdict(pass, travellerVillageId),
      });
    }
  };
  for (let i = 0; i <= last; i++) meet('there', i);
  for (let i = last; i >= 0; i--) meet('back', i);
  return out;
}

/**
 * Cena dne cesty výpravy s `people` lidmi v mincích: lidé × denní obilí dospělého
 * (`FOOD_NEED_KG_PER_YEAR.adult` ÷ 365) ÷ `MARKET.grainKgPerCoin` (plán 2026-12-05-patrols –
 * Úloha 10).
 */
export function tripDayCoins(people: number): number {
  return (people * FOOD_NEED_KG_PER_YEAR.adult) / 365 / MARKET.grainKgPerCoin;
}

/** Poplatky jedné mapy na jedné cestě (tam, nebo zpět). */
interface MapFees {
  leg: RoutePatrol['leg'];
  mapIndex: number;
  coins: number;
  fees: { patrol: RoutePatrol; coins: number }[];
}

/**
 * Rozhodnutí výpravy u hlídek na cestě (Rozhodnutí plánu 7): zastaví-li ji některá hlídka (vlastní
 * bez průchodu), nejede (`PATROL_BLOCKED_REASON`). Poplatky se sčítají po mapách a cestách. Na
 * domovské a cílové mapě se platí vždy – na všechny dohromady nemá-li ves mince, nejede
 * (`PATROL_TOLL_REASON`). Mapu mezi nimi (v pořadí cesty) zaplatí, je-li součet jejích poplatků
 * nejvýš objížďka (`detourDays` × `dayCoins`; při shodě zaplatí jako karavana – `decideAtToll`)
 * a zbývají-li mince, jinak ji objede (`detourMaps` – přejezd mapy navíc). Táž hlídka tam i zpět
 * dostane jedno mýto se součtem.
 */
export function routeTolls(route: RoutePatrols, budget: RouteTollBudget): RouteTolls {
  if (route.met.some((p) => p.verdict.kind === 'blocked')) {
    return { ok: false, reason: PATROL_BLOCKED_REASON };
  }
  const maps: MapFees[] = [];
  for (const patrol of route.met) {
    if (patrol.verdict.kind !== 'fee') continue;
    let map = maps.find((m) => m.leg === patrol.leg && m.mapIndex === patrol.mapIndex);
    if (!map) {
      map = { leg: patrol.leg, mapIndex: patrol.mapIndex, coins: 0, fees: [] };
      maps.push(map);
    }
    map.coins += patrol.verdict.coins;
    map.fees.push({ patrol, coins: patrol.verdict.coins });
  }
  const atEnd = (m: MapFees): boolean => m.mapIndex === 0 || m.mapIndex === route.lastMap;
  const mustPay = maps.filter(atEnd).reduce((sum, m) => sum + m.coins, 0);
  if (mustPay > budget.coins) return { ok: false, reason: PATROL_TOLL_REASON };
  let left = budget.coins - mustPay;
  const detourCoins = budget.detourDays * budget.dayCoins;
  const paid: MapFees['fees'] = [];
  const detourMaps: { there: number[]; back: number[] } = { there: [], back: [] };
  for (const map of maps) {
    if (atEnd(map)) {
      paid.push(...map.fees);
    } else if (map.coins <= detourCoins && map.coins <= left) {
      left -= map.coins;
      paid.push(...map.fees);
    } else if (map.leg === 'there') {
      detourMaps.there.push(map.mapIndex);
    } else {
      detourMaps.back.push(map.mapIndex);
    }
  }
  const tollPaid: RouteTollPaid[] = [];
  for (const { patrol, coins } of paid) {
    const known = tollPaid.find((t) => t.key === patrol.key);
    if (known) known.coins += coins;
    else {
      const at = patrol.at ? { at: patrol.at } : {};
      tollPaid.push({ villageId: patrol.villageId, key: patrol.key, coins, ...at });
    }
  }
  return {
    ok: true,
    tollCoins: tollPaid.reduce((sum, t) => sum + t.coins, 0),
    tollPaid,
    detourMaps,
  };
}
