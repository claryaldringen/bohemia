import { foodNeedOf } from '../village/people/people';
import { sameCell } from '../village/people/world-grid';
import type { BuildingGoods, CaptureRef, TradeGood, TradeGoods } from '../village/types';
import { FOOD_GOODS } from '../village/core/building-stores';
import { atWarWith, buildingsAtHand, stockAtHand, takeFromBuildings } from './building-access';
import { homeVillageIds, isCaptive } from './journey-homes';
import type { JourneyGroup, JourneyMember, JourneyState } from './journey-types';
import { MissingData, type TickOut } from './tick-context';
import type { CampaignWorld } from './war-types';
import { mapHostId } from './map-host';

// Jídlo z budov na místě (plán Dobývání budov – Úloha 6; building-capture.md – Vybavení budovy,
// Rozhodnutí plánu 9): lidé výpravy na mapě vsi ve válce (ne zajatci, jen se zásobou `foodKg`) sní
// na začátku dne svou denní potřebu napřed z budovy, ve které jsou, pak z ostatních budov k dispozici
// v jejich pořadí, poměrně ze všech jedlých druhů budovy; co nenajdou, jedí z toho, co nesou
// (`eatOnRoad`). Ves se o snědeném dozví `building-taken` s `eaten`.

/** Technická mez, ne pravidlo: šum plovoucí čárky. */
const EPS = 1e-9;

/** Jedlé zboží budov v pevném pořadí (`FOOD_GOODS`; víno v litrech se počítá jako kg – `edibleLootKg`). */
const EDIBLE: readonly TradeGood[] = Object.values(FOOD_GOODS);

/** Budova, ve které hlouček `g` stojí uvnitř ve vsi `villageId`; jinak null. */
function insideOf(g: JourneyGroup, villageId: string): CaptureRef | null {
  const at = g.inside;
  if (at === undefined || at.kind === 'forest' || at.villageId !== villageId) return null;
  return at.kind === 'church'
    ? { kind: 'church', churchId: at.churchId }
    : { kind: 'dwelling', dwellingId: at.dwellingId };
}

const sameRef = (a: CaptureRef, b: CaptureRef): boolean =>
  a.kind === 'church'
    ? b.kind === 'church' && a.churchId === b.churchId
    : b.kind === 'dwelling' && a.dwellingId === b.dwellingId;

/**
 * Začátek dne: lidé na mapách vsí ve válce sní z budov k dispozici (Rozhodnutí plánu 9);
 * `building-taken` s `eaten` za každou budovu, ze které se jedlo; vrátí snědené kg po číslech lidí
 * (`eatOnRoad` jim odečte potřebu). Mapa, ves ani rod vsi ještě nenačtené – `MissingData`.
 */
export function eatFromBuildings(
  s: JourneyState,
  world: CampaignWorld,
  out: TickOut,
): Map<number, number> {
  const fed = new Map<number, number>();
  const home = new Set(homeVillageIds(s));
  const seen: JourneyGroup['cell'][] = [];
  for (const g of s.groups) {
    if (seen.some((c) => sameCell(c, g.cell))) continue;
    seen.push(g.cell);
    const map = world.landscapeOf(g.cell);
    if (map === null) throw new MissingData([{ ...g.cell }], []);
    const villageId = mapHostId(map);
    if (villageId === undefined || home.has(villageId) || !atWarWith(villageId, world)) continue;
    const village = world.villageAt(villageId, s.day);
    if (village === null) {
      if (world.villageGone?.(villageId)) continue;
      throw new MissingData([], [villageId]);
    }
    const on = world.partiesOn;
    const facts = on === undefined ? [] : on(g.cell);
    if (facts === null) throw new MissingData([{ ...g.cell }], []);
    const here = new Map(s.groups.filter((x) => sameCell(x.cell, g.cell)).map((x) => [x.id, x]));
    const eaters = s.members.filter(
      (m) => m.status === 'active' && m.foodKg !== undefined && !isCaptive(m) && here.has(m.group),
    );
    if (eaters.length === 0) continue;
    const refs = buildingsAtHand(s, villageId, village, facts);
    // zásoby budov, ze kterých se jí (zbytek po dosavadním vzatém); `left` ubývá s každým strávníkem
    const left = stockAtHand(s, villageId, village, refs).map(({ ref, goods }) => ({
      ref,
      have: goods,
      goods: { ...goods.goods } as TradeGoods,
      eaten: {} as TradeGoods,
    }));
    for (const m of eaters) {
      let need = foodNeedOf(m.bornDay, s.day);
      const own = insideOf(here.get(m.group)!, villageId);
      const order = [
        ...left.filter((b) => own !== null && sameRef(b.ref, own)),
        ...left.filter((b) => own === null || !sameRef(b.ref, own)),
      ];
      for (const b of order) {
        if (!(need > EPS)) break;
        need -= eatFrom(b, need, m, fed);
      }
    }
    for (const b of left) {
      if (Object.keys(b.eaten).length === 0) continue;
      const want: BuildingGoods = { goods: b.eaten };
      takeFromBuildings(
        s,
        villageId,
        [{ ref: b.ref, goods: b.have }],
        want,
        out,
        true,
        village.lastDay,
      );
    }
  }
  return fed;
}

/**
 * Strávník `m` sní z budovy `b` nejvýš `need` kg poměrně ze všech jejích jedlých druhů; vrátí
 * snědené kg (mutuje zbytek budovy, snědené po druzích a `fed`).
 */
function eatFrom(
  b: { goods: TradeGoods; eaten: TradeGoods },
  need: number,
  m: JourneyMember,
  fed: Map<number, number>,
): number {
  const total = EDIBLE.reduce((kg, good) => kg + (b.goods[good] ?? 0), 0);
  if (!(total > EPS)) return 0;
  const share = Math.min(1, need / total);
  for (const good of EDIBLE) {
    const part = (b.goods[good] ?? 0) * share;
    if (!(part > 0)) continue;
    b.goods[good] = (b.goods[good] ?? 0) - part;
    b.eaten[good] = (b.eaten[good] ?? 0) + part;
  }
  const eaten = total * share;
  fed.set(m.ref.personId, (fed.get(m.ref.personId) ?? 0) + eaten);
  return eaten;
}
