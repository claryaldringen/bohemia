import type { JourneyFight, JourneyState } from '../domain/war/journey-types';

// Kdo je kdo v boji skupin pro scénu (plán 2026-12-06-groups – Úloha B6, web): hráč vybírá své
// bojovníky klikem a pravým tlačítkem napadne člověka druhé strany – web potřebuje k id bojovníka
// výpravu, skupinu a osobu (cíl Útoku) a u lidí hráče jejich ves (výběr).

/**
 * Bojovník boje skupin: výprava `journeyId`, skupina `partyId` a osoba `personId` (id v její vsi);
 * `villageId` – domovská ves u lidí hráče (smí je vybrat a řídit), cizí null.
 */
export interface FighterSeat {
  journeyId: string;
  partyId: number;
  personId: number;
  villageId: string | null;
}

/** Bojovníci boje podle id bojovníka (`a:`, `d:`, `j:<výprava>:` – `journey-fight.ts`). */
export type FightRoster = Record<string, FighterSeat>;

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
