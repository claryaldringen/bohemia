import { buildingKind, enterableBuildings } from '../village/core/building-stores';
import { TRADE_GOOD_VALUES } from '../village/rules';
import type { GridCell } from '../village/people/world-grid';
import { sameCell } from '../village/people/world-grid';
import { groupTradeOffer } from '../village/trade/group-trade';
import { COIN_GOOD, GOLD_GOOD, TRADE_GOODS } from '../village/trade/goods';
import type { CaptureRef, TradeGood, TradeGoods, VillageState } from '../village/types';
import { sameRef } from './building-access';
import { dist2 } from './dist';
import { churchDoorOf, houseDoor } from './journey-inside';
import { npcLeaderOf, npcTurnReason } from './journey-npc';
import { turnHome } from './journey-parties';
import { takeGoodsHere } from './journey-take';
import { roomForPurchase } from './journey-trade-load';
import type { BuildingTarget, ChurchTarget, JourneyParty, JourneyState } from './journey-types';
import type { Pos } from './march-grid';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import { WAR } from './rules-war';
import { mapHostId } from './map-host';

// NPC velitel po vyhraném nájezdu (plán Dobývání budov – Úloha 9; building-capture.md – NPC velitel,
// Rozhodnutí plánu 14; Martin: „nejvíc cenností bude v kostele, pak ve dvorci, pak v dílnách a pak až
// v prostých obydlích“): skupina s `npcRaided` bere budovy vsi v pořadí `CAPTURE.npcOrder`, v každém
// druhu tu s nejbližšími dveřmi k hloučku velitele (remíza nižší id), i s lidmi uvnitř – jde na ni
// Útokem `enter` (boj u dveří jako u hráče). U dveří naloží vybavení budovy od nejcennějšího za kg
// (`npcGoodsOrder`) do nosnosti (`takeGoodsHere`), plno nebo nic dalšího – domů. Nezapaluje.

const EPS = 1e-6;

/**
 * Pořadí zboží od nejcennějšího za kg (Rozhodnutí plánu 14): mince a zlato (neváží) napřed, pak cena
 * `groupTradeOffer(village, day)` ÷ `carryKg`, remíza pořadí `TRADE_GOODS`; zboží bez ceny nebo bez
 * hmotnosti (seno, lidé, dobytek) na konci v pořadí `TRADE_GOODS`.
 */
export function npcGoodsOrder(village: VillageState, day: number): TradeGood[] {
  const prices = groupTradeOffer(village, day).prices;
  const rank = (good: TradeGood): number => TRADE_GOODS.indexOf(good);
  const weightless: readonly TradeGood[] = [COIN_GOOD, GOLD_GOOD];
  const value = (good: TradeGood): number => {
    const kg = TRADE_GOOD_VALUES[good].carryKg;
    const price = prices[good];
    return kg > 0 && price !== undefined ? price / kg : -1;
  };
  const priced = TRADE_GOODS.filter((g) => !weightless.includes(g) && value(g) >= 0).sort(
    (a, b) => value(b) - value(a) || rank(a) - rank(b),
  );
  const rest = TRADE_GOODS.filter((g) => !weightless.includes(g) && value(g) < 0);
  return [...weightless, ...priced, ...rest];
}

/** Všechno zboží, kolik jen je (`takeGoodsHere` ho omezí na to, co budova má a co unese). */
function everything(): TradeGoods {
  const goods: TradeGoods = {};
  for (const good of TRADE_GOODS) goods[good] = Number.POSITIVE_INFINITY;
  return goods;
}

/** Dveře budovy `ref` (null – nestojí). */
function doorOf(
  s: JourneyState,
  villageId: string,
  ref: CaptureRef,
  cell: GridCell,
  ctx: TickContext,
): Pos | null {
  return ref.kind === 'church'
    ? churchDoorOf(s, villageId, ref.churchId, ctx)
    : houseDoor(s, villageId, ref.dwellingId, ctx, cell);
}

/**
 * Rozkaz hráče NPC skupině (Jdi, Stráž – `order`, `patrol`): skupina přestane plenit, `npcRaided`
 * zmizí a splní, co hráč řekl. Příkaz bez `people` platí všem; jinak skupinám jejich lidí.
 */
export function stopPlundering(s: JourneyState, people: readonly number[] | undefined): void {
  for (const p of s.parties) {
    if (!p.npcRaided) continue;
    const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
    const hit = s.members.some(
      (m) => groups.has(m.group) && (people === undefined || people.includes(m.ref.personId)),
    );
    if (hit) delete p.npcRaided;
  }
}

/** Kdo nad budovou skončil: skupina jde domů, `npcRaided` mizí. */
function finish(s: JourneyState, p: JourneyParty): void {
  delete p.npcRaided;
  turnHome(s, p);
}

/** Útok `enter` na budovu `ref` (`approachBuilding` / `approachChurch` ji dokončí u dveří). */
function aim(
  p: JourneyParty,
  village: VillageState,
  villageId: string,
  houseId: string,
  ref: CaptureRef,
  door: Pos,
  cell: GridCell,
): void {
  if (ref.kind === 'church') {
    const church = village.churches?.find((c) => c.id === ref.churchId);
    const target: ChurchTarget = {
      kind: 'church',
      villageId,
      churchId: ref.churchId,
      houseId,
      cell: { ...cell },
      pos: { ...door },
      roof: church ? { x: church.position.x, z: church.position.z } : { ...door },
      way: 'door',
      mode: 'enter',
      raided: true,
    };
    p.attack = target;
    return;
  }
  const target: BuildingTarget = {
    kind: 'building',
    villageId,
    dwellingId: ref.dwellingId,
    houseId,
    cell: { ...cell },
    pos: { ...door },
    raided: true,
    mode: 'enter',
  };
  p.attack = target;
}

/**
 * NPC skupina se živým velitelem, `npcRaided` a bez útoku (`journeyTick` hned za `npcStep`): u budovy
 * `at` (do `WAR.burn.reachM`) naloží její vybavení (`takeGoodsHere` s `only: [at]`; budova, ke které
 * nedošli, nebo prohraný boj – bez nakládky), pak míří na další budovu (`BuildingTarget` /
 * `ChurchTarget` s `mode: 'enter'` a `raided`); plno nebo nic dalšího → `turnHome`, `npcRaided`
 * zmizí. Skupina v boji či v útoku čeká; mimo `out` nebo bez velitele pole mizí. Ves či mapa
 * nenačtená – `MissingData`.
 */
export function npcPlunderStep(
  s: JourneyState,
  _tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const { world } = ctx;
  for (const p of [...s.parties]) {
    const r = p.npcRaided;
    if (!r) continue;
    const leader = npcLeaderOf(s, p);
    if (!leader || p.phase !== 'out') {
      delete p.npcRaided;
      continue;
    }
    // ztráty jako u tažení; jídla na cestu domů se tu nehlídá – lidé jedí ze zásob budov vsi
    if (npcTurnReason(s, p, world, null) === 'routed') {
      finish(s, p);
      continue;
    }
    if (p.attack !== undefined || p.engaged !== undefined) continue;
    const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
    const groups = s.groups.filter((g) => g.party === p.id && alive.has(g.id));
    const lead = groups.find((g) => g.id === leader.group) ?? groups[0];
    if (!lead) {
      finish(s, p);
      continue;
    }
    const cell = lead.cell;
    const map = world.landscapeOf(cell);
    if (map === null) throw new MissingData([{ ...cell }], []);
    const houseId = world.alarmOf?.(r.villageId)?.houseId ?? null;
    if (mapHostId(map) !== r.villageId || houseId === null) {
      finish(s, p);
      continue;
    }
    const village = world.villageAt(r.villageId, s.day);
    if (village === null) {
      if (world.villageGone?.(r.villageId)) {
        finish(s, p);
        continue;
      }
      throw new MissingData([], [r.villageId]);
    }
    if (r.at) {
      const door = doorOf(s, r.villageId, r.at, cell, ctx);
      // místo útoku `enter` jsou dveře budovy (`aim` míří na ně)
      const site = door;
      const near = site
        ? groups.filter(
            (g) =>
              sameCell(g.cell, cell) &&
              dist2(g.pos, site) <= WAR.burn.reachM * WAR.burn.reachM + EPS,
          )
        : [];
      if (near.length > 0) {
        takeGoodsHere(
          s,
          near.map((g) => g.id),
          r.villageId,
          { goods: everything() },
          npcGoodsOrder(village, s.day),
          ctx,
          out,
          [r.at],
        );
      }
      r.done.push(r.at);
      delete r.at;
    }
    const ids = groups.map((g) => g.id);
    if (!(roomForPurchase(s, ids) > EPS)) {
      finish(s, p);
      continue;
    }
    const left = enterableBuildings(village).filter((ref) => !r.done.some((d) => sameRef(d, ref)));
    const kind = left[0] ? buildingKind(village, left[0]) : null;
    let best: { ref: CaptureRef; door: Pos; d: number } | null = null;
    for (const ref of left) {
      if (buildingKind(village, ref) !== kind) continue;
      const door = doorOf(s, r.villageId, ref, cell, ctx);
      if (door === null) continue;
      const d = dist2(door, lead.pos);
      if (best === null || d < best.d - EPS) best = { ref, door, d };
    }
    if (best === null) {
      // druh bez stojící budovy – zbylé druhy zkusí příští krok; nic nezbylo – domů
      for (const ref of left) if (buildingKind(village, ref) === kind) r.done.push(ref);
      if (left.length === 0 || kind === null) finish(s, p);
      continue;
    }
    r.at = best.ref;
    aim(p, village, r.villageId, houseId, best.ref, best.door, cell);
  }
}
