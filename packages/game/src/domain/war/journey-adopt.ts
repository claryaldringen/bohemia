import { cloneData } from '../village/core/clone';
import type { AdoptBody } from './campaign-types';
import { herderNear, receiveAnimals } from './journey-animals';
import { addHome, memberKey } from './journey-homes';
import { receiveCarts } from './journey-carts';
import { orderParty, recruitMember } from './journey-parties';
import type { JourneyGroup, JourneyMember, JourneyParty, JourneyState } from './journey-types';

// Předání jednotek výpravě jiného hráče (plán 2026-12-08-captives-forest-herds – Úloha 2; groups.md –
// Zajetí, les a dobytek – rozhodnutí plánu 3): lidé, kteří přestanou patřit jedné výpravě (uprchlý
// zajatec, později útěk do lesa či cizí stádo), přejdou k jinému hráči – do jeho výpravy záměrem
// `adopt`, nebo do nové výpravy (`newJourney` s `adopt`). Ves o tom ví z události, kterou pošle ten,
// kdo předání vytvořil; tady se jen postaví nová skupina.

/**
 * Předání `body` v taktu `tick` (mutuje stav): domov každého předaného (`addHome`), nová skupina
 * (id z `nextId`) s jedním hloučkem na místě `pos` mapy `cell` – paměť cesty je prázdná, cesta domů
 * se hledá odtud. S `then` „Domů“ jde každý hlouček do vsi svých lidí (`orderParty`), jinak skupina
 * stojí a čeká jako každá bez rozkazu (`JOURNEY.waitDays`). Totéž `adoptId` podruhé nic (doručení
 * po pádu). Člověk, který ve výpravě už je (ves a číslo – `memberKey`; Úloha 4), se přeskočí.
 * Zajatec (`captive` – Úloha 4) přijde se značkou zajatce, bez síly a bez domova ve výpravě
 * (`addHome` jen vlastním lidem); zdraví z předání (`health`). S `then` „Vejít do lesa“ (útěk při
 * varování – Úloha 12) jde skupina ke dveřím lesa (`target.pos`) a po dojití vejde (`entering`
 * s `byAlarm`); uprchlík nese klíč útěku (`refuge`) – výprava ho ohlásí vsi (`alarmForestStep`).
 * S `then` Útok (obrana mostu správcem – plán 2026-12-10-bridge-defence, Úloha 4) skupina útočí na
 * sekáče jako po Útoku hráče a brání most (`defends`); obránce nese klíč předání (`defence`) –
 * výprava ho ohlásí vsi (`bridgeDefenceStep`).
 * Předané kusy (`animals` – cizí stádo, Úloha 14) jdou do hloučku pasáka `herder`, stojí-li do
 * `HERDS.herderM` od místa předání, jinak s předanými lidmi, jinak stojí na místě jako stádo bez
 * pasáka (`receiveAnimals`).
 */
export function adoptUnits(s: JourneyState, body: AdoptBody, tick: number): void {
  if (s.adopted?.includes(body.adoptId) === true) return;
  s.adopted = [...(s.adopted ?? []), body.adoptId];
  const known = new Set(s.members.map(memberKey));
  const fresh: JourneyMember[] = [];
  for (const person of body.people) {
    const key = memberKey(person.recruit);
    if (known.has(key)) continue;
    known.add(key);
    const m = recruitMember(person.recruit, -1);
    if (person.captive !== undefined) {
      m.captive = structuredClone(person.captive);
      m.strength = 0;
      m.lord = false;
    } else addHome(s, person.home);
    if (person.escapee !== undefined) m.escapee = person.escapee;
    if (person.health !== undefined) m.health = person.health;
    if (person.refuge !== undefined) m.refuge = person.refuge;
    if (person.defence !== undefined) m.defence = person.defence;
    fresh.push(m);
  }
  const animals = body.animals ?? [];
  const carts = body.carts ?? [];
  const withPeople = fresh.length > 0 ? addParty(s, body, fresh, tick) : null;
  if (animals.length === 0 && carts.length === 0) return;
  // kusy a vozy jdou k pasákovi, stojí-li u místa předání, jinak s předanými lidmi, jinak stojí
  // (Úloha 14; vozy – groups.md, Doplnění 10. 12. 2026)
  const herder = body.herder === undefined ? null : herderNear(s, body.herder, body);
  const to = herder ?? withPeople;
  if (carts.length === 0) {
    receiveAnimals(s, animals, to, body, tick);
    return;
  }
  const group = to ?? standGroup(s, body, tick, animals.length > 0);
  receiveAnimals(s, animals, group, body, tick);
  receiveCarts(s, carts, group);
}

/** Nová skupina bez lidí na místě předání (vůz bez vozky; se stádem bez pasáka od taktu `tick`). */
function standGroup(s: JourneyState, at: AdoptBody, tick: number, herd: boolean): JourneyGroup {
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  const g: JourneyGroup = {
    id: s.nextId++,
    party: party.id,
    order: 'follow-leader',
    cell: { ...at.cell },
    pos: { ...at.pos },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
    ...(herd ? { strayTick: tick } : {}),
  };
  s.parties.push(party);
  s.groups.push(g);
  return g;
}

/** Nová skupina předaných lidí `fresh` na místě předání a rozkaz `then`; vrací její hlouček. */
function addParty(
  s: JourneyState,
  body: AdoptBody,
  fresh: JourneyMember[],
  tick: number,
): JourneyGroup {
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  const g: JourneyGroup = {
    id: s.nextId++,
    party: party.id,
    order: 'follow-leader',
    cell: { ...body.cell },
    pos: { ...body.pos },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
  };
  s.parties.push(party);
  s.groups.push(g);
  for (const m of fresh) s.members.push({ ...m, group: g.id });
  const from = { cell: { ...body.cell }, pos: { ...body.pos } };
  const then = body.then;
  if (then?.kind === 'home') orderParty(s, party, then, from);
  if (then?.kind === 'enter') {
    const t = then.target;
    orderParty(s, party, { kind: 'go', cell: { ...t.cell }, pos: { ...t.pos } }, from);
    g.entering = { ...structuredClone(t), byAlarm: { threat: then.threat } };
  }
  if (then?.kind === 'attack') {
    // jako Útok hráče (`aimAt`): skupina stojí, čekání neběží, krok taktu ji pošle k cíli
    party.arrivedTick = null;
    party.attack = cloneData(then.target);
    party.defends = { ...then.defends, threatDay: s.day };
  }
  return g;
}
