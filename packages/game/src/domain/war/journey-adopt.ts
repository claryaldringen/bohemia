import type { AdoptBody } from './campaign-types';
import { addHome, memberKey } from './journey-homes';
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
 * (`addHome` jen vlastním lidem); zdraví z předání (`health`).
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
    fresh.push(m);
  }
  if (fresh.length === 0) return;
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
  if (body.then?.kind === 'home') {
    orderParty(s, party, body.then, { cell: { ...body.cell }, pos: { ...body.pos } });
  }
}
