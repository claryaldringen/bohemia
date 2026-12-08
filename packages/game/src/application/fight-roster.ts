import type {
  JourneyCaravanRaid,
  JourneyFight,
  JourneyRaid,
  JourneyState,
} from '../domain/war/journey-types';
import type { FightRoster } from '../domain/war/scene-view';

// Kdo je kdo v boji skupin pro scénu (plán 2026-12-06-groups – Úloha B6, web): hráč vybírá své
// bojovníky klikem a pravým tlačítkem napadne člověka druhé strany – web potřebuje k id bojovníka
// výpravu, skupinu a osobu (cíl Útoku) a u lidí hráče jejich ves (výběr).

export type { FighterSeat, FightRoster } from '../domain/war/scene-view';

/**
 * Bojovníci boje `fight` výpravy `owner`, jak je vidí hráč `playerId`: útočníci výpravy (`a:` –
 * skupina z jejích lidí), cíl (`d:`) a hosté (`j:<výprava>:`). Útočník, který už ve výpravě není,
 * se vynechá.
 */
export function fightRoster(
  owner: JourneyState,
  fight: JourneyFight,
  playerId: string,
): FightRoster {
  const partyOfGroup = new Map(owner.groups.map((g) => [g.id, g.party]));
  const partyOfPerson = new Map(
    owner.members.map((m) => [m.ref.personId, partyOfGroup.get(m.group)]),
  );
  const own = (player: string, villageId: string): string | null =>
    player === playerId ? villageId : null;
  const out: FightRoster = {};
  for (const f of fight.battle.fighters) {
    const personId = f.ref;
    if (f.id.startsWith('a:')) {
      const partyId = partyOfPerson.get(personId);
      if (partyId === undefined) continue;
      out[f.id] = {
        journeyId: owner.id,
        partyId,
        personId,
        villageId: own(owner.playerId, owner.home.villageId),
      };
    } else if (f.id.startsWith('d:')) {
      const t = fight.target;
      out[f.id] = {
        journeyId: t.journeyId,
        partyId: t.partyId,
        personId,
        villageId: own(t.playerId, t.villageId),
      };
    } else {
      const g = (fight.guests ?? []).find((x) => f.id.startsWith(`j:${x.journeyId}:`));
      if (!g) continue;
      out[f.id] = {
        journeyId: g.journeyId,
        partyId: g.partyId,
        personId,
        villageId: own(g.playerId, g.villageId),
      };
    }
  }
  return out;
}

/**
 * Bojovníci boje nájezdu `raid` výpravy `owner` (řízení mužů v nájezdu – groups.md, bod 7), jak je
 * vidí hráč `playerId`: útočníci (`a:<pořadí v raid.people>` – osoba, skupina, jeho ves u hráče
 * výpravy) a vesničané napadené vsi (`d:<id>` – `raidVillageId`; ves u jejího hráče
 * `villageOwner`). Útočník, který už ve výpravě není, se vynechá.
 */
export function raidRoster(
  owner: JourneyState,
  raid: JourneyRaid,
  playerId: string,
  villageOwner: string | null,
): FightRoster {
  const partyOfGroup = new Map(owner.groups.map((g) => [g.id, g.party]));
  const partyOfPerson = new Map(
    owner.members.map((m) => [m.ref.personId, partyOfGroup.get(m.group)]),
  );
  const villageId = raid.target.villageId;
  const out: FightRoster = {};
  for (const f of raid.battle?.fighters ?? []) {
    if (f.id.startsWith('a:')) {
      const personId = raid.people[f.ref];
      const partyId = personId === undefined ? undefined : partyOfPerson.get(personId);
      if (personId === undefined || partyId === undefined) continue;
      out[f.id] = {
        journeyId: owner.id,
        partyId,
        personId,
        villageId: owner.playerId === playerId ? owner.home.villageId : null,
      };
    } else if (f.id.startsWith('d:')) {
      out[f.id] = {
        journeyId: owner.id,
        partyId: -1,
        personId: f.ref,
        villageId: villageOwner === playerId ? villageId : null,
        raidVillageId: villageId,
      };
    }
  }
  return out;
}

/**
 * Bojovníci přepadení karavany `raid` výpravy `owner` (plán 2026-12-06-groups – Úloha B14), jak je
 * vidí hráč `playerId`: útočníci výpravy (`a:<id osoby>` – skupina, ves u hráče výpravy) a kupci
 * (`d:<číslo>` – klíč karavany, Útok na ně je Útok na karavanu). Útočník, který už ve výpravě
 * není, se vynechá.
 */
export function caravanRoster(
  owner: JourneyState,
  raid: JourneyCaravanRaid,
  playerId: string,
): FightRoster {
  const partyOfGroup = new Map(owner.groups.map((g) => [g.id, g.party]));
  const partyOfPerson = new Map(
    owner.members.map((m) => [m.ref.personId, partyOfGroup.get(m.group)]),
  );
  const out: FightRoster = {};
  for (const f of raid.battle?.fighters ?? []) {
    if (f.id.startsWith('a:')) {
      const partyId = partyOfPerson.get(f.ref);
      if (partyId === undefined) continue;
      out[f.id] = {
        journeyId: owner.id,
        partyId,
        personId: f.ref,
        villageId: owner.playerId === playerId ? owner.home.villageId : null,
      };
    } else if (f.id.startsWith('d:')) {
      out[f.id] = {
        journeyId: owner.id,
        partyId: -1,
        personId: f.ref,
        villageId: null,
        caravanKey: raid.key,
      };
    }
  }
  return out;
}
