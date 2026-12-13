import { churchCapacity, churchDoor } from '../village/buildings/church-geometry';
import { churchRoofed } from '../village/buildings/church-roof';
import { dwellingGatePoint } from '../village/paths/network-grid';
import { isLineMan } from '../village/people/dynasty';
import { sameCell, type GridCell } from '../village/people/world-grid';
import { DWELLINGS } from '../village/rules';
import type { CaptureRef, Church } from '../village/types';
import { atWarWith, buildingsAtHand } from './building-access';
import { fightStrength } from './fight-strength';
import { gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import { doorForest, forestExit, forestRegionAt } from './forest-regions';
import { haulAtDoor, leaveCartsAtForest, unloadOnExit } from './journey-cart-stand';
import { standingGroup } from './journey-captives';
import { pendingMovedIn, settleMembers } from './journey-settle';
import { homeOf, homeVillageIds, isCaptive, memberHomeId, memberKey } from './journey-homes';
import type {
  EnterTarget,
  GroupInside,
  JourneyCommand,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
  PartyPresence,
} from './journey-types';
import type { Pos } from './march-grid';

// Budova – vejít a vyjít (groups.md, řádky 40 a 42; plán 2026-12-08-captives-forest-herds – Úloha 7):
// hráč pošle lidi do domu vlastní vsi výpravy (`enter` – `journey-parties.ts` je pošle ke dveřím
// a hloučkům dá `entering`); po dojití zajatci vejdou (`settleInside` – hlouček `inside` v nové
// skupině, ves dostane `captive-housed`), ostatní lidé stojí u dveří (do domu věznitele nevcházejí).
// Uvnitř hlouček nejde, nejí z výpravy (jí ve vsi jako host), rozkazy mu neplatí a čekání mu neběží;
// ven ho pustí rozkaz Vyjít (`exitGroups`) nebo zánik domu (shořel, zbořen – Review Focus 1): vyjde na
// dveře a stojí, ves dostane `captive-left`.
// Hustý les jako budova (groups.md, řádky 44–46; Úloha 10 plánu): hráč pošle lidi do lesa (`enter`
// s cílem `forest` – ke dveřím lesa nejblíž kliknutí, `forestDoorFor`); po dojití vejde celý hlouček
// – vlastní lidé, zajatci jen se svými lidmi (sami zůstanou u dveří), i stádo, které za ním jde. Les
// nemá mez. Uvnitř je nikdo nevidí ani nenapadne (fakta `partiesOn`, varování, objevování, šelmy),
// jedí, co nesou, a skupina s vlastními lidmi nečeká – stojí, dokud ji hráč nevyvede (vejít je
// rozkaz – návrh Clauda). Les zmizí pod ukrytými (klučení – dveře už do lesa nevedou): vyjdou na
// dveře, nebo na nejbližší průchodnou buňku (Review Focus 2). Hlouček uvnitř budovy, který dostal
// cíl jinak než rozkazem hráče (návrat domů, dezerce), napřed vyjde (`leaveWhenSent`).
// Kostel vlastní vsi (groups.md, řádek 55; plán 2026-12-10-church-attack – Rozhodnutí plánu 4, Úloha
// 6): hráč pošle lidi (i lidi ze vsi) ke dveřím kostela se střechou (`churchDoor`); po dojití vejdou
// vlastní lidé, kolik se vejde (`churchCapacity` – Otázka 4, návrh Clauda 10. 12. 2026), zajatci,
// lidé nad kapacitu a dobytek stojí venku u dveří v nové skupině. Uvnitř jako v lese – nikdo je
// nevidí ani nenapadne (ve faktech jen s `church` pro Útok na kostel – `churchGroupsIn`), jedí, co
// nesou, nečekají. Kostel zanikne nebo vyhoří – vyjdou na dveře; hořící střecha (záměr `smoke-out` od
// útočníka – Úloha 7) je vyžene ven hned v taktu doručení (`smokeOut`). Jen det-math.

/** Je hlouček uvnitř budovy? */
export function isInside(g: Pick<JourneyGroup, 'inside'>): boolean {
  return g.inside !== undefined;
}

/** Hloučky uvnitř budov (id). */
export function insideGroupIds(s: Pick<JourneyState, 'groups'>): Set<number> {
  return new Set(s.groups.filter(isInside).map((g) => g.id));
}

/** Jsou všechny hloučky skupiny `p` uvnitř budov (skupina stojí, čekání jí neběží)? */
export function partyInside(s: Pick<JourneyState, 'groups'>, p: Pick<JourneyParty, 'id'>): boolean {
  const own = s.groups.filter((g) => g.party === p.id);
  return own.length > 0 && own.every(isInside);
}

/** Hloučky v domech (id) – zajatci v nich jedí ve vsi jako hosté, ne z výpravy (`eatOnRoad`). */
export function houseGroupIds(s: Pick<JourneyState, 'groups'>): Set<number> {
  return new Set(s.groups.filter((g) => g.inside?.kind === 'house').map((g) => g.id));
}

/**
 * Skupina `p` je celá v lese, v kostele či v obydlí a jsou s ní živí vlastní lidé (ne jen zajatci) –
 * stojí, dokud ji hráč nevyvede, čekání jí neběží (Úloha 10 plánu – vejít je rozkaz; kostel – Úloha 6
 * plánu 2026-12-10-church-attack; ozbrojení v obydlí – Úloha 4 plánu Dobývání budov).
 */
export function partyHidden(
  s: Pick<JourneyState, 'groups' | 'members'>,
  p: Pick<JourneyParty, 'id'>,
): boolean {
  const own = s.groups.filter((g) => g.party === p.id);
  const hides = (g: JourneyGroup): boolean =>
    g.inside?.kind === 'forest' || g.inside?.kind === 'church' || g.inside?.kind === 'house';
  if (own.length === 0 || !own.every(hides)) return false;
  const ids = new Set(own.map((g) => g.id));
  return s.members.some((m) => ids.has(m.group) && m.status === 'active' && !isCaptive(m));
}

/** Mají hloučky `a` a `b` totéž „uvnitř“ (oba venku, nebo v téže budově týmiž dveřmi)? */
export function sameInside(
  a: Pick<JourneyGroup, 'inside'>,
  b: Pick<JourneyGroup, 'inside'>,
): boolean {
  const x = a.inside;
  const y = b.inside;
  if (x === undefined || y === undefined) return x === y;
  if (x.door.x !== y.door.x || x.door.z !== y.door.z) return false;
  if (x.kind === 'house') {
    return y.kind === 'house' && x.villageId === y.villageId && x.dwellingId === y.dwellingId;
  }
  if (x.kind === 'church') {
    return y.kind === 'church' && x.villageId === y.villageId && x.churchId === y.churchId;
  }
  return y.kind === 'forest' && x.forestId === y.forestId;
}

/**
 * Dveře domu `dwellingId` vsi `villageId` v den výpravy – brána obydlí, odkud vychází síť pěšin
 * (`dwellingGatePoint`: kus před koncem šíje, na pozemku před brankou), ne střed domu; ke dveřím se
 * při Vejít jde a na dveře se vyjde. Dům není (shořel, zbořen) nebo ves zanikla – null; ves či mapa
 * vsi ještě nenačtená – `MissingData`. `cell` – mapa vsi (cizí ves; chybí – domov výpravy `homeOf`).
 */
export function houseDoor(
  s: Pick<JourneyState, 'day' | 'home' | 'homes'>,
  villageId: string,
  dwellingId: number,
  ctx: TickContext,
  cell: GridCell = homeOf(s, villageId).cell,
): Pos | null {
  if (ctx.world.villageGone?.(villageId) === true) return null;
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  const d = village.dwellings.find((x) => x.id === dwellingId);
  if (!d) return null;
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  const gate = dwellingGatePoint(map.landscape, {
    type: d.type,
    position: d.position,
    ...(d.plot ? { plot: d.plot } : {}),
    ...(d.plainShape ? { plainShape: true } : {}),
    ...(d.workshop ? { craft: d.workshop.craft } : {}),
  });
  return { x: gate.x, z: gate.z };
}

/**
 * Kostel `churchId` vsi `villageId` v den výpravy, stojí-li se střechou (Úloha 6 plánu
 * 2026-12-10-church-attack): kostel ve stavu vsi není (staveniště, jiná ves), vyhořel (`churchRoofed`)
 * nebo ves zanikla – null; ves ještě nenačtená – `MissingData`.
 */
function standingChurch(
  s: Pick<JourneyState, 'day'>,
  villageId: string,
  churchId: number,
  ctx: TickContext,
): Church | null {
  if (ctx.world.villageGone?.(villageId) === true) return null;
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  const church = village.churches?.find((c) => c.id === churchId);
  return church !== undefined && churchRoofed(church) ? church : null;
}

/**
 * Dveře kostela `churchId` vsi `villageId` v den výpravy (`churchDoor` – vchod v západní stěně, jako
 * scéna a cesta ke kostelu): ke dveřím se při Vejít jde a na dveře se vyjde. Kostel nestojí či nemá
 * střechu – null (`standingChurch`).
 */
export function churchDoorOf(
  s: Pick<JourneyState, 'day'>,
  villageId: string,
  churchId: number,
  ctx: TickContext,
): Pos | null {
  const church = standingChurch(s, villageId, churchId, ctx);
  return church === null ? null : doorOf(church);
}

/** Dveře kostela `church` (`churchDoor`). */
function doorOf(church: Church): Pos {
  const d = churchDoor(church.type, church.dims, church.position);
  return { x: d.x, z: d.z };
}

/**
 * Fakta skupin venku – bez hloučků v kostele (`PartyPresence.church`) a v obydlí (`house`): ty nikdo
 * nevidí ani nenapadne (Útok na skupinu, Stráž, varování; groups.md, řádek 45 – jako les; Úloha 6
 * plánu 2026-12-10-church-attack, Úloha 2 plánu Dobývání budov).
 */
export function outsidePresences(presences: readonly PartyPresence[]): PartyPresence[] {
  return presences.filter((p) => p.church === undefined && p.house === undefined);
}

/** Hloučky výprav v obydlí `dwellingId` vsi `villageId` z faktů mapy (jen pro dobývání budovy). */
export function houseGroupsIn(
  presences: readonly PartyPresence[],
  villageId: string,
  dwellingId: number,
): PartyPresence[] {
  return presences.filter(
    (p) => p.house?.villageId === villageId && p.house.dwellingId === dwellingId,
  );
}

/** Hloučky výprav v kostele `churchId` vsi `villageId` z faktů mapy (jen pro Útok na kostel). */
export function churchGroupsIn(
  presences: readonly PartyPresence[],
  villageId: string,
  churchId: number,
): PartyPresence[] {
  return presences.filter(
    (p) => p.church?.villageId === villageId && p.church.churchId === churchId,
  );
}

/**
 * Po pohybu: hlouček s `entering`, který došel, vejde (`enterHouse`, `enterChurch`, `enterForest`).
 * Hlouček uvnitř, jehož budova zanikla (dům není, kostel vyhořel či zanikl, dveře už do lesa nevedou –
 * les vykácen), vyjde (`leave`); les pod dveřmi změnil id (část vykácena) – hlouček je dál v lese pod
 * novým id.
 */
export function settleInside(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void {
  for (const g of [...s.groups]) {
    const inside = g.inside;
    if (inside?.kind === 'house') {
      if (houseDoor(s, inside.villageId, inside.dwellingId, ctx, g.cell) === null) {
        leave(s, g, tick, ctx, out);
      }
      continue;
    }
    if (inside?.kind === 'church') {
      if (standingChurch(s, inside.villageId, inside.churchId, ctx) === null) {
        leave(s, g, tick, ctx, out);
      }
      continue;
    }
    if (inside?.kind === 'forest') {
      const id = doorForest(gridOf(inside.cell, s.day, ctx), inside.door, inside.forestId);
      if (id === null) leave(s, g, tick, ctx, out);
      else inside.forestId = id;
      continue;
    }
    const t = g.entering;
    if (t === undefined || !g.arrived) continue;
    delete g.entering;
    if (t.kind === 'house') enterHouse(s, g, t, tick, ctx, out);
    else if (t.kind === 'church') enterChurch(s, g, t, tick, ctx);
    else enterForest(s, g, t, tick, ctx);
  }
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
}

/**
 * Ozbrojený člen výpravy (plán Dobývání budov – Úloha 4; Rozhodnutí plánu 8): osoba ze stavu jeho vsi
 * v den výpravy, která se podle `fightStrength` bije (`armed` – muž rodu, muž v letech obránce); žena,
 * dítě, stařec a zajatec ne. Ves ještě nenačtená – `MissingData`.
 */
export function isArmedMember(s: JourneyState, m: JourneyMember, ctx: TickContext): boolean {
  if (isCaptive(m) || m.disarmed === true) return false;
  const villageId = memberHomeId(s, m);
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  const person = village.people.find((x) => x.id === m.ref.personId);
  return person !== undefined && fightStrength(village, person, s.day, null).armed === true;
}

/** Fakta skupin výprav na mapě `cell`; svět bez dotazu – žádné, nenačtené – `MissingData`. */
export function factsOn(cell: GridCell, ctx: TickContext): readonly PartyPresence[] {
  const on = ctx.world.partiesOn;
  if (on === undefined) return [];
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return found;
}

/**
 * Obydlí `dwellingId` vsi `villageId` na mapě `cell` má výprava k dispozici (plán Dobývání budov –
 * Úloha 4; Rozhodnutí plánu 1 a 8): ves je na mapě, její rod je ve válce s rodem výpravy
 * (`atWarWith`) a uvnitř nejsou lidé jiného rodu (`buildingsAtHand`). Vlastní ves výpravy se neptá.
 */
export function houseAtHand(
  s: JourneyState,
  villageId: string,
  dwellingId: number,
  cell: GridCell,
  ctx: TickContext,
): boolean {
  return buildingAtHand(s, villageId, { kind: 'dwelling', dwellingId }, cell, ctx);
}

/** Budova `ref` (obydlí, nebo kostel) vsi `villageId` je k dispozici (`houseAtHand`). */
export function buildingAtHand(
  s: JourneyState,
  villageId: string,
  ref: CaptureRef,
  cell: GridCell,
  ctx: TickContext,
): boolean {
  if (homeVillageIds(s).includes(villageId)) return true;
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  if (!map.villageIds.includes(villageId) || !atWarWith(villageId, ctx.world)) return false;
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  return buildingsAtHand(s, villageId, village, factsOn(cell, ctx)).some((r) =>
    ref.kind === 'church'
      ? r.kind === 'church' && r.churchId === ref.churchId
      : r.kind === 'dwelling' && r.dwellingId === ref.dwellingId,
  );
}

/**
 * Hlouček `g` došel ke dveřím domu `t` (Úloha 7 plánu 2026-12-08-captives-forest-herds; Úloha 4 plánu
 * Dobývání budov; Úloha 3 plánu Dobytí vsi – neozbrojení se napřed nastěhují, `settleMembers`): stojí-li na mapě vsi domu a dům stojí (cizí ves – i k dispozici, `houseAtHand`),
 * jdou do domu v nové skupině (`inside`, stojí na dveřích) zajatci vlastní vsi, bez meze (`captive-housed`
 * vsi domu za každého), a ozbrojení (`isArmedMember`), kolik se jich vejde (`DWELLINGS[type].capacity`
 * bez lidí výprav, kteří už uvnitř jsou); neozbrojení, ozbrojení nad kapacitu, zajatci v cizí vsi
 * a dobytek stojí u dveří.
 */
function enterHouse(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'house' }>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = homeVillageIds(s).includes(t.villageId);
  const cell = own ? homeOf(s, t.villageId).cell : g.cell;
  if (!sameCell(g.cell, cell)) return;
  const atHand = houseAtHand(s, t.villageId, t.dwellingId, cell, ctx);
  const door = atHand ? houseDoor(s, t.villageId, t.dwellingId, ctx, cell) : null;
  const place: GroupInside | null =
    door === null ? null : { ...t, door: { ...door }, enteredTick: tick };
  // pořadí u dveří: zajatci vlastní vsi, pak se nastěhují neozbrojení (i do vsi rodu mimo domovské
  // vsi výpravy), pak ozbrojení (Rozhodnutí plánu 3)
  const captives =
    own && place !== null
      ? s.members.filter((m) => m.group === g.id && m.status === 'active' && isCaptive(m))
      : [];
  for (const m of captives) housed(s, m, place!, out);
  settleMembers(s, g, t, tick, ctx, out);
  if (!s.groups.includes(g) || place === null || door === null) return;
  const village = ctx.world.villageAt(t.villageId, s.day)!;
  const dwelling = village.dwellings.find((x) => x.id === t.dwellingId)!;
  const alive = s.members.filter((m) => m.group === g.id && m.status === 'active');
  const free =
    DWELLINGS[dwelling.type].capacity -
    houseOccupants(s, t, cell, ctx) -
    pendingMovedIn(s, t.villageId, village, t.dwellingId);
  const armed = alive
    .filter((m) => !isCaptive(m) && isArmedMember(s, m, ctx))
    .slice(0, Math.max(0, free));
  const going = new Set([...captives, ...armed]);
  if (going.size === 0) return;
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  s.parties.push(party);
  const apart =
    going.size < alive.length ||
    (s.animals ?? []).some((a) => a.group === g.id) ||
    (s.carts ?? []).some((c) => c.group === g.id);
  let into = g;
  if (apart) {
    into = standingGroup(s.nextId++, party.id, g.cell, door);
    s.groups.push(into);
    for (const m of going) m.group = into.id;
  } else {
    g.party = party.id;
    stand(g, door);
  }
  into.inside = place;
}

/**
 * Kolik lidí výprav je už v obydlí cíle `t` na mapě `cell` (bez zajatců): živí lidé hloučků této
 * výpravy v něm a lidé jiných výprav v něm podle faktů mapy (`houseGroupsIn`).
 */
export function houseOccupants(
  s: JourneyState,
  t: Extract<EnterTarget, { kind: 'house' }>,
  cell: GridCell,
  ctx: TickContext,
): number {
  const ids = new Set(
    s.groups
      .filter(
        (g) =>
          g.inside?.kind === 'house' &&
          g.inside.villageId === t.villageId &&
          g.inside.dwellingId === t.dwellingId,
      )
      .map((g) => g.id),
  );
  const own = s.members.filter(
    (m) => m.status === 'active' && !isCaptive(m) && ids.has(m.group),
  ).length;
  return houseGroupsIn(factsOn(cell, ctx), t.villageId, t.dwellingId)
    .flatMap((p) => p.groups)
    .reduce((n, x) => n + x.members.length, own);
}

/**
 * Hlouček `g` došel ke dveřím kostela `t` (Úloha 6 plánu 2026-12-10-church-attack): stojí-li na mapě
 * vsi kostela a kostel stojí se střechou, vejdou jeho živí vlastní lidé v pořadí výpravy, kolik se
 * vejde (`churchCapacity` bez těch, kdo už uvnitř jsou – `churchOccupants`; Otázka 4), a stojí na
 * dveřích. Zajatci, lidé nad kapacitu a kusy dobytka zůstanou venku, kde hlouček stojí, v nové stojící
 * skupině (čekání jim běží od teď – skupina v kostele nečeká, `partyHidden`); nevejde-li nikdo,
 * hlouček z části skupiny, která už v kostele je či do něj jde, stojí venku ve své skupině.
 */
function enterChurch(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'church' }>,
  tick: number,
  ctx: TickContext,
): void {
  const own = homeVillageIds(s).includes(t.villageId);
  const cell = own ? homeOf(s, t.villageId).cell : g.cell;
  if (!sameCell(g.cell, cell)) return;
  const church = standingChurch(s, t.villageId, t.churchId, ctx);
  if (church === null) return;
  // cizí kostel jen k dispozici a jen ozbrojení (plán Dobývání budov – Úloha 4)
  if (!buildingAtHand(s, t.villageId, { kind: 'church', churchId: t.churchId }, cell, ctx)) return;
  const alive = s.members.filter((m) => m.group === g.id && m.status === 'active');
  const free = churchCapacity(church.type, church.dims) - churchOccupants(s, t, cell, ctx);
  const going = alive
    .filter((m) => !isCaptive(m) && (own || isArmedMember(s, m, ctx)))
    .slice(0, Math.max(0, free));
  const staying = alive.filter((m) => !going.includes(m));
  const herd = (s.animals ?? []).filter((a) => a.group === g.id);
  if (going.length === 0) {
    if (s.groups.some((x) => x !== g && x.party === g.party)) g.party = newParty(s, tick).id;
    return;
  }
  if (staying.length > 0 || herd.length > 0) {
    const rest = standingGroup(s.nextId++, newParty(s, tick).id, g.cell, g.pos);
    s.groups.push(rest);
    for (const m of staying) m.group = rest.id;
    for (const a of herd) a.group = rest.id;
  }
  const door = doorOf(church);
  stand(g, door);
  g.inside = { ...t, door: { ...door }, enteredTick: tick };
}

/** Nová stojící skupina hráče (čeká od taktu `tick`). */
function newParty(s: JourneyState, tick: number): JourneyParty {
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  s.parties.push(party);
  return party;
}

/**
 * Kolik lidí už je v kostele cíle `t` na mapě `cell`: živí lidé hloučků této výpravy v něm a lidé
 * jiných výprav v něm podle faktů mapy (`churchGroupsIn`; svět bez dotazu – žádní, nenačtené –
 * `MissingData`).
 */
function churchOccupants(
  s: JourneyState,
  t: Extract<EnterTarget, { kind: 'church' }>,
  cell: GridCell,
  ctx: TickContext,
): number {
  const ids = new Set(
    s.groups
      .filter(
        (g) =>
          g.inside?.kind === 'church' &&
          g.inside.villageId === t.villageId &&
          g.inside.churchId === t.churchId,
      )
      .map((g) => g.id),
  );
  const own = s.members.filter((m) => ids.has(m.group) && m.status === 'active').length;
  const on = ctx.world.partiesOn;
  if (on === undefined) return own;
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  const others = churchGroupsIn(found, t.villageId, t.churchId).flatMap((p) => p.groups);
  return others.reduce((n, x) => n + x.members.length, own);
}

/**
 * Hlouček `g` došel ke dveřím lesa (Úloha 10): stojí-li na mapě cíle u hustého lesa (`doorForest` –
 * přednost les pod kliknutím) a jsou v něm živí vlastní lidé, vejde celý – lidé, zajatci i stádo,
 * které za ním jde; dveře jsou místo, kde stojí. Zajatci bez svých lidí zůstanou venku.
 */
function enterForest(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'forest' }>,
  tick: number,
  ctx: TickContext,
): void {
  if (!sameCell(g.cell, t.cell)) return;
  // vozy do lesa nevejdou – zůstanou stát, lidé jdou ke dveřím a vejdou (journey-cart-stand.ts)
  if (leaveCartsAtForest(s, g, t, ctx)) return;
  // lidé vynášejí vozy u kraje lesa, dokud nejsou prázdné (journey-cart-stand.ts)
  if (haulAtDoor(s, g, t, tick)) return;
  const grid = gridOf(t.cell, s.day, ctx);
  const forestId = doorForest(grid, g.pos, forestRegionAt(grid, t.pos) ?? undefined);
  if (forestId === null) return;
  const own = s.members.some((m) => m.group === g.id && m.status === 'active' && !isCaptive(m));
  if (!own) return;
  stand(g, g.pos);
  g.inside = {
    kind: 'forest',
    cell: { ...t.cell },
    forestId,
    door: { ...g.pos },
    enteredTick: tick,
    ...(t.byAlarm ? { byAlarm: { threat: t.byAlarm.threat, threatDay: s.day } } : {}),
  };
}

/**
 * Hlouček uvnitř budovy dostal cíl jinak než rozkazem hráče (rozkazy uvnitř neplatí – návrat domů po
 * konci služby, dezerce, rozdělení podle vsí): napřed vyjde na dveře (`captive-left` za zajatce
 * domu) a jde dál po cíli – nikdo nechodí po mapě skrytý (návrh Clauda). Před pohybem.
 */
export function leaveWhenSent(s: JourneyState, ctx: TickContext, out: TickOut): void {
  for (const g of s.groups) {
    const inside = g.inside;
    if (inside === undefined || g.arrived || g.goal === null) continue;
    delete g.inside;
    g.pos = exitPos(s, inside, ctx);
    if (inside.kind === 'forest') unloadOnExit(s, g, g.pos);
    if (inside.kind === 'house') captivesLeft(s, g, inside, out);
  }
}

/**
 * Rozkaz Vyjít (`exit`): vybraní lidé hloučků uvnitř budov – zajatci `captives` (ves a číslo), vlastní
 * lidé `people`; bez obojího všichni, s `people` bez `captives` žádný zajatec (jako `order`) – vyjdou
 * na dveře a stojí v nové skupině (vyjde-li celý hlouček, ve své), čekání jim běží od tohoto taktu.
 */
export function exitGroups(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'exit' }>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const people = command.people === undefined ? null : new Set(command.people);
  const captives =
    command.captives === undefined
      ? command.people === undefined
        ? null
        : new Set<string>()
      : new Set(command.captives.map((ref) => memberKey({ ref })));
  const picked = (m: JourneyMember): boolean =>
    isCaptive(m)
      ? captives === null || captives.has(memberKey(m))
      : people === null || people.has(m.ref.personId);
  for (const g of [...s.groups]) {
    if (!g.inside) continue;
    const alive = s.members.filter((m) => m.group === g.id && m.status === 'active');
    const going = alive.filter(picked);
    if (going.length === 0) continue;
    if (going.length < alive.length) {
      const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
      const part: JourneyGroup = { ...structuredClone(g), id: s.nextId++, party: party.id };
      s.parties.push(party);
      s.groups.push(part);
      for (const m of going) m.group = part.id;
      leave(s, part, tick, ctx, out);
      // v lese zůstali jen zajatci – jsou ponechaní, čekání jim běží od teď (groups.md, řádek 51)
      const rest = s.parties.find((p) => p.id === g.party);
      if (g.inside.kind === 'forest' && rest && !partyHidden(s, rest)) rest.arrivedTick = tick;
    } else leave(s, g, tick, ctx, out);
  }
}

/**
 * Střecha budovy `building` (kostel, nebo obydlí) vsi `villageId` hoří (záměr `smoke-out` – plán
 * 2026-12-10-church-attack, Rozhodnutí plánu 8, Úloha 7; plán Dobývání budov – Úloha 4; groups.md,
 * řádky 35 a 56): všechny hloučky výpravy v ní vyjdou v tomto taktu dveřmi (jako Vyjít – stojí,
 * čekání jim běží od teď); oheň sám nikoho nezabije. Kdo do budovy teprve jde (`entering`), dojde ke
 * dveřím a zůstane venku – do hořící budovy nikdo nevejde (Review Focus 2).
 */
export function smokeOut(
  s: JourneyState,
  villageId: string,
  building: CaptureRef,
  ctx: TickContext,
  out: TickOut,
): void {
  const here = (x: EnterTarget | GroupInside | undefined): boolean => {
    if (x === undefined || x.kind === 'forest' || x.villageId !== villageId) return false;
    return building.kind === 'church'
      ? x.kind === 'church' && x.churchId === building.churchId
      : x.kind === 'house' && x.dwellingId === building.dwellingId;
  };
  for (const g of [...s.groups]) {
    if (here(g.inside)) leave(s, g, s.tick, ctx, out);
    else if (here(g.entering)) delete g.entering;
  }
}

/** Hlouček `g` vyjde z budovy (`leave`) – útěk při varování jde pak domů (`alarmForestStep`). */
export function leaveBuilding(
  s: JourneyState,
  g: JourneyGroup,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  leave(s, g, tick, ctx, out);
}

/**
 * Hlouček `g` vyjde z budovy: stojí na dveřích (z lesa, jehož dveře už nejsou průchodné, na nejbližší
 * průchodné buňce – `forestExit`), jeho skupina stojí a čeká od taktu `tick`; ves domu dostane
 * `captive-left` za každého zajatce (přestane ho živit a vést).
 */
function leave(
  s: JourneyState,
  g: JourneyGroup,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const inside = g.inside;
  if (!inside) return;
  delete g.inside;
  const door = exitPos(s, inside, ctx);
  stand(g, door);
  if (inside.kind === 'forest') unloadOnExit(s, g, door);
  const party = s.parties.find((p) => p.id === g.party);
  if (party) {
    party.phase = 'out';
    party.arrivedTick = tick;
  }
  if (inside.kind === 'house') captivesLeft(s, g, inside, out);
}

/** Kam hlouček z budovy `inside` vyjde: dveře domu či kostela, u lesa `forestExit`. */
function exitPos(s: JourneyState, inside: GroupInside, ctx: TickContext): Pos {
  if (inside.kind !== 'forest') return { ...inside.door };
  return forestExit(gridOf(inside.cell, s.day, ctx), inside.door);
}

/** Ves domu `inside` se dozví, že zajatci hloučku `g` vyšli (`captive-left`). */
function captivesLeft(
  s: JourneyState,
  g: JourneyGroup,
  inside: Extract<GroupInside, { kind: 'house' }>,
  out: TickOut,
): void {
  for (const m of s.members) {
    if (m.group !== g.id || m.status !== 'active' || !m.captive) continue;
    out.events.push({
      villageId: inside.villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'captive-left', prisonerId: m.captive.prisonerId },
    });
  }
}

/** Hlouček stojí na místě `pos` – bez cíle a bez paměti cesty. */
function stand(g: JourneyGroup, pos: Pos): void {
  g.pos = { ...pos };
  g.goal = null;
  g.route = [];
  g.leg = null;
  g.arrived = true;
  delete g.orderedPos;
}

/** Ves domu se dozví, že zajatec `m` vešel (`captive-housed` – Úloha 7). */
function housed(
  s: JourneyState,
  m: JourneyMember,
  inside: Extract<GroupInside, { kind: 'house' }>,
  out: TickOut,
): void {
  const c = m.captive!;
  const p = c.person;
  out.events.push({
    villageId: inside.villageId,
    day: s.day,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: {
      kind: 'captive-housed',
      prisonerId: c.prisonerId,
      journeyId: s.id,
      dwellingId: inside.dwellingId,
      ref: { ...m.ref },
      ...(p.name === undefined ? {} : { name: p.name }),
      ...(isLineMan(p) ? { noble: true as const } : {}),
      ...(p.faith === 'christian' ? {} : { pagan: true as const }),
      bornDay: p.bornDay,
      sinceDay: c.sinceDay,
    },
  });
}
