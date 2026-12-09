import { dwellingGatePoint } from '../village/paths/network-grid';
import { isLineMan } from '../village/people/dynasty';
import { sameCell } from '../village/people/world-grid';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { standingGroup } from './journey-captives';
import { homeOf, isCaptive, memberKey } from './journey-homes';
import type {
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
// dveře a stojí, ves dostane `captive-left`. Hustý les jako budova přibude s Úlohou 10. Jen det-math.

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

/**
 * Dveře domu `dwellingId` vsi `villageId` v den výpravy – brána obydlí, odkud vychází síť pěšin
 * (`dwellingGatePoint`: kus před koncem šíje, na pozemku před brankou), ne střed domu; ke dveřím se
 * při Vejít jde a na dveře se vyjde. Dům není (shořel, zbořen) nebo ves zanikla – null; ves či mapa
 * vsi ještě nenačtená – `MissingData`.
 */
export function houseDoor(
  s: Pick<JourneyState, 'day' | 'home' | 'homes'>,
  villageId: string,
  dwellingId: number,
  ctx: TickContext,
): Pos | null {
  if (ctx.world.villageGone?.(villageId) === true) return null;
  const village = ctx.world.villageAt(villageId, s.day);
  if (village === null) throw new MissingData([], [villageId]);
  const d = village.dwellings.find((x) => x.id === dwellingId);
  if (!d) return null;
  const cell = homeOf(s, villageId).cell;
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
 * Po pohybu: hlouček s `entering`, který stojí na mapě vsi domu, vejde – jeho živí zajatci jdou do
 * domu v nové skupině (`inside`, stojí na dveřích; `captive-housed` vsi domu za každého), ostatní
 * stojí u dveří; dům není – nikdo nevejde. Hlouček uvnitř, jehož dům zanikl, vyjde (`leave`).
 */
export function settleInside(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void {
  for (const g of [...s.groups]) {
    if (g.inside) {
      if (houseDoor(s, g.inside.villageId, g.inside.dwellingId, ctx) === null) {
        leave(s, g, tick, out);
      }
      continue;
    }
    const t = g.entering;
    if (t === undefined || !g.arrived) continue;
    delete g.entering;
    if (!sameCell(g.cell, homeOf(s, t.villageId).cell)) continue;
    const door = houseDoor(s, t.villageId, t.dwellingId, ctx);
    if (door === null) continue;
    const alive = s.members.filter((m) => m.group === g.id && m.status === 'active');
    const captives = alive.filter(isCaptive);
    if (captives.length === 0) continue;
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
    into.inside = { ...t, door: { ...door }, enteredTick: tick };
    for (const m of captives) housed(s, m, into.inside, out);
  }
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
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
      leave(s, part, tick, out);
    } else leave(s, g, tick, out);
  }
}

/**
 * Hlouček `g` vyjde z budovy: stojí na dveřích, jeho skupina stojí a čeká od taktu `tick`; ves domu
 * dostane `captive-left` za každého zajatce (přestane ho živit a vést).
 */
function leave(s: JourneyState, g: JourneyGroup, tick: number, out: TickOut): void {
  const inside = g.inside;
  if (!inside) return;
  delete g.inside;
  stand(g, inside.door);
  const party = s.parties.find((p) => p.id === g.party);
  if (party) {
    party.phase = 'out';
    party.arrivedTick = tick;
  }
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
function housed(s: JourneyState, m: JourneyMember, inside: GroupInside, out: TickOut): void {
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
