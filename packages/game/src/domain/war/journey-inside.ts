import { dwellingGatePoint } from '../village/paths/network-grid';
import { isLineMan } from '../village/people/dynasty';
import { sameCell, type GridCell } from '../village/people/world-grid';
import { gridOf, MissingData, type TickContext, type TickOut } from './campaign-tick';
import { doorForest, forestExit, forestRegionAt } from './forest-regions';
import { standingGroup } from './journey-captives';
import { homeOf, isCaptive, memberKey } from './journey-homes';
import type {
  EnterTarget,
  GroupInside,
  JourneyCommand,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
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
// cíl jinak než rozkazem hráče (návrat domů, dezerce), napřed vyjde (`leaveWhenSent`). Jen det-math.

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

/** Hloučky v domech (id) – jedí ve vsi jako hosté, ne z výpravy (`eatOnRoad`). */
export function houseGroupIds(s: Pick<JourneyState, 'groups'>): Set<number> {
  return new Set(s.groups.filter((g) => g.inside?.kind === 'house').map((g) => g.id));
}

/**
 * Skupina `p` je celá v lese a jsou s ní živí vlastní lidé (ne jen zajatci) – stojí, dokud ji hráč
 * nevyvede, čekání jí neběží (Úloha 10 plánu – vejít je rozkaz).
 */
export function partyHidden(
  s: Pick<JourneyState, 'groups' | 'members'>,
  p: Pick<JourneyParty, 'id'>,
): boolean {
  const own = s.groups.filter((g) => g.party === p.id);
  if (own.length === 0 || !own.every((g) => g.inside?.kind === 'forest')) return false;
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
 * Po pohybu: hlouček s `entering`, který došel, vejde (`enterHouse`, `enterForest`). Hlouček uvnitř,
 * jehož budova zanikla (dům není, dveře už do lesa nevedou – les vykácen), vyjde (`leave`); les pod
 * dveřmi změnil id (část vykácena) – hlouček je dál v lese pod novým id.
 */
export function settleInside(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void {
  for (const g of [...s.groups]) {
    const inside = g.inside;
    if (inside?.kind === 'house') {
      if (houseDoor(s, inside.villageId, inside.dwellingId, ctx) === null) {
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
    else enterForest(s, g, t, tick, ctx);
  }
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
}

/**
 * Hlouček `g` došel ke dveřím domu `t` (Úloha 7): stojí-li na mapě vsi domu a dům stojí, jeho živí
 * zajatci jdou do domu v nové skupině (`inside`, stojí na dveřích; `captive-housed` vsi domu za
 * každého), ostatní stojí u dveří.
 */
function enterHouse(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'house' }>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (!sameCell(g.cell, homeOf(s, t.villageId).cell)) return;
  const door = houseDoor(s, t.villageId, t.dwellingId, ctx);
  if (door === null) return;
  const alive = s.members.filter((m) => m.group === g.id && m.status === 'active');
  const captives = alive.filter(isCaptive);
  if (captives.length === 0) return;
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  s.parties.push(party);
  let into = g;
  if (captives.length < alive.length) {
    into = standingGroup(s.nextId++, party.id, g.cell, door);
    s.groups.push(into);
    for (const m of captives) m.group = into.id;
  } else {
    g.party = party.id;
    stand(g, door);
  }
  const inside: GroupInside = { ...t, door: { ...door }, enteredTick: tick };
  into.inside = inside;
  for (const m of captives) housed(s, m, inside, out);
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
  stand(g, exitPos(s, inside, ctx));
  const party = s.parties.find((p) => p.id === g.party);
  if (party) {
    party.phase = 'out';
    party.arrivedTick = tick;
  }
  if (inside.kind === 'house') captivesLeft(s, g, inside, out);
}

/** Kam hlouček z budovy `inside` vyjde: dveře domu, u lesa `forestExit`. */
function exitPos(s: JourneyState, inside: GroupInside, ctx: TickContext): Pos {
  if (inside.kind === 'house') return { ...inside.door };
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
